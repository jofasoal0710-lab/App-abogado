"use server";

import { isSaneISODate } from "@/lib/date-limits";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { invoices, payments } from "@/db/schema";
import { invoiceAccessSql } from "@/lib/access";
import { canWriteInvoice } from "@/lib/matter-write";
import { requirePermission } from "@/lib/auth";
import { bankPaymentReference, isAlreadyRegistered, MAX_STATEMENT_BYTES, matchPayments, parseBankCsv, type OpenInvoice, type Proposal } from "@/lib/bank-import-core";
import { stampSessionActor } from "@/lib/data-audit";
import { todayISO } from "@/lib/dates";
import { loadAdjustments, netTotal, reconcileStatus } from "@/lib/invoice-queries";
import { summarizeInvoice } from "@/lib/invoices";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";

export type AnalyzeState = { error?: string; proposals?: Proposal[]; debitsSkipped?: number; invalid?: number; fileName?: string } | undefined;

/** Lee el estado de cuenta (CSV) y propone a qué factura emitida corresponde cada depósito. No guarda nada. */
export async function analyzeStatementAction(_prev: AnalyzeState, formData: FormData): Promise<AnalyzeState> {
  const user = await requirePermission("facturacion.cobros");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Elige el archivo CSV de tu estado de cuenta." };
  if (file.size > MAX_STATEMENT_BYTES) return { error: "El archivo es muy grande (máximo 1 MB). Descarga solo el mes que quieres conciliar." };
  if (!/\.(csv|txt)$/i.test(file.name)) return { error: "El archivo debe ser un CSV (la mayoría de los bancos lo ofrecen al descargar el estado de cuenta)." };
  const parsed = parseBankCsv(await file.text());
  if (parsed.error) return { error: parsed.error };
  if (!parsed.rows.length) return { error: "No encontré depósitos en el archivo (solo se leen los créditos).", debitsSkipped: parsed.debitsSkipped, invalid: parsed.invalid };

  const rows = await db.query.invoices.findMany({
    where: (i, { and: a, eq: e }) => a(e(i.status, "emitida"), e(i.kind, "factura"), invoiceAccessSql(user)),
    with: { client: true, items: true, payments: true },
  });
  const adjustments = await loadAdjustments(db, rows.map((r) => r.id));
  const today = todayISO();
  const open: OpenInvoice[] = rows
    .map((r) => ({ id: r.id, number: r.number ?? `#${r.id}`, clientName: r.client.name, outstandingCents: summarizeInvoice(r, today, adjustments.get(r.id)).outstandingCents }))
    .filter((o) => o.outstandingCents > 0);
  const existing = rows.flatMap((r) => r.payments.map((p) => ({ invoiceId: r.id, amountCents: p.amountCents, paidAt: p.paidAt, reference: p.reference })));
  // Un depósito que ya se registró (se volvió a subir el mismo archivo) no se propone otra vez.
  const proposals = matchPayments(parsed.rows, open).map((p) =>
    p.invoiceId !== null && isAlreadyRegistered(existing, { invoiceId: p.invoiceId, amountCents: p.row.amountCents, date: p.row.date, reference: p.row.reference })
      ? { ...p, invoiceId: null, invoiceNumber: undefined, clientName: undefined, confidence: "ninguna" as const, reason: "Este depósito ya está registrado como cobro: no se propone otra vez." }
      : p);
  return { proposals, debitsSkipped: parsed.debitsSkipped, invalid: parsed.invalid, fileName: file.name };
}

export type RegisterItem = { invoiceId: number; amountCents: number; date: string; reference: string };
export type RegisterResult = { ok: number; failed: { invoiceId: number; error: string }[] };

/** Registra como cobros los depósitos que la persona confirmó. Cada uno se vuelve a validar aquí: acceso, factura emitida y saldo. */
export async function registerBankPaymentsAction(items: RegisterItem[]): Promise<RegisterResult> {
  const user = await requirePermission("facturacion.cobros");
  const list = (Array.isArray(items) ? items : []).slice(0, 200);
  const result: RegisterResult = { ok: 0, failed: [] };
  const today = todayISO();
  const seen = new Set<number>();
  for (const it of list) {
    const id = Number(it?.invoiceId);
    const cents = Number(it?.amountCents);
    const date = isSaneISODate(it?.date) && it.date <= today ? it.date : today;
    const fail = (error: string) => void result.failed.push({ invoiceId: id, error });
    if (!Number.isInteger(id) || !Number.isInteger(cents) || cents <= 0) { fail("Datos no válidos."); continue; }
    if (seen.has(id)) { fail("Esa factura ya se incluyó en esta conciliación."); continue; }
    seen.add(id);
    if (!(await canWriteInvoice(user, id))) { fail("No tienes acceso a esa factura."); continue; }
    try {
      await db.transaction(async (tx) => {
        await stampSessionActor(tx);
        const [inv] = await tx.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.status, "emitida"), eq(invoices.kind, "factura"))).for("update");
        if (!inv) throw new Error("La factura ya no admite cobros.");
        const total = (await netTotal(tx, id)) ?? 0;
        const paid = (await tx.select({ a: payments.amountCents }).from(payments).where(eq(payments.invoiceId, id))).reduce((s, p) => s + p.a, 0);
        if (cents > total - paid) throw new Error("El depósito es mayor que el saldo actual de la factura.");
        const prev = await tx.select({ invoiceId: payments.invoiceId, amountCents: payments.amountCents, paidAt: payments.paidAt, reference: payments.reference }).from(payments).where(eq(payments.invoiceId, id));
        if (isAlreadyRegistered(prev, { invoiceId: id, amountCents: cents, date, reference: String(it.reference ?? "") })) throw new Error("Este depósito ya está registrado como cobro de esa factura.");
        await tx.insert(payments).values({ invoiceId: id, amountCents: cents, paidAt: date, method: "transferencia", reference: bankPaymentReference(String(it.reference ?? "")) });
        await reconcileStatus(tx, id);
      });
      result.ok++;
    } catch (err) {
      fail(err instanceof Error ? err.message : "No se pudo registrar.");
    }
  }
  if (result.ok) {
    const { ip } = await requestMeta();
    await logSecurityEvent("cobros_conciliados", { actorId: user.id, ip, detail: `${result.ok} cobro(s) registrados desde un estado de cuenta` });
    revalidatePath("/facturas");
    revalidatePath("/pendientes");
  }
  return result;
}
