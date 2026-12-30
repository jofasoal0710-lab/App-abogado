"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { invoices, matterNotes, payments, paymentNotices } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { canWriteInvoice } from "@/lib/matter-write";
import { stampSessionActor } from "@/lib/data-audit";
import { todayISO } from "@/lib/dates";
import { netTotal, reconcileStatus } from "@/lib/invoice-queries";
import { str } from "@/lib/actions";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requirePermission, requireUser } from "@/lib/auth";

/** «Registrar movimiento»: deja una nota en el expediente para que deje de contar como parado. */
export async function registerMovementAction(matterId: number, formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) redirect(`/pendientes?error=${encodeURIComponent(ACCESS_DENIED)}`);
  const text = str(formData, "movimiento").slice(0, 2000);
  if (text.length < 2) redirect("/pendientes?error=" + encodeURIComponent("Escribe qué pasó con el expediente."));
  await db.insert(matterNotes).values({ matterId, authorId: user.id, body: `Movimiento: ${text}` });
  revalidatePath("/pendientes");
  revalidatePath("/");
  redirect("/pendientes?ok=1");
}

const back = (kind: "ok" | "error", msg: string): never => redirect(`/pendientes?${kind}=${encodeURIComponent(msg)}`);

/** Confirma un «Ya pagué» del cliente: registra el pago (con su comprobante) y marca la factura como pagada si queda cubierta. */
export async function confirmNoticeAction(noticeId: number): Promise<void> {
  const user = await requirePermission("facturacion.cobros");
  const [n] = await db.select().from(paymentNotices).where(eq(paymentNotices.id, noticeId)).limit(1);
  if (!n || n.status !== "pendiente") return back("error", "Ese aviso ya fue atendido.");
  if (!(await canWriteInvoice(user, n.invoiceId))) return back("error", ACCESS_DENIED);
  let error: string | null = null;
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    const [locked] = await tx.select().from(paymentNotices).where(eq(paymentNotices.id, noticeId)).for("update");
    if (!locked || locked.status !== "pendiente") return void (error = "Ese aviso ya fue atendido.");
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, n.invoiceId)).for("update");
    if (!inv || inv.status !== "emitida" || inv.kind !== "factura") return void (error = "La factura ya no admite pagos.");
    const total = (await netTotal(tx, inv.id)) ?? 0;
    const paid = (await tx.select({ a: payments.amountCents }).from(payments).where(eq(payments.invoiceId, inv.id))).reduce((s, p) => s + p.a, 0);
    if (n.amountCents > total - paid) return void (error = "El monto avisado es mayor que el saldo actual: rechaza el aviso o registra el pago a mano.");
    await tx.insert(payments).values({ invoiceId: inv.id, amountCents: n.amountCents, paidAt: todayISO(), method: "transferencia", reference: `Aviso del cliente: ${n.reference}` });
    await reconcileStatus(tx, inv.id);
    await tx.update(paymentNotices).set({ status: "confirmado", handledById: user.id, handledAt: new Date() }).where(eq(paymentNotices.id, noticeId));
  });
  revalidatePath("/pendientes");
  revalidatePath("/facturas");
  revalidatePath(`/facturas/${n.invoiceId}`);
  revalidatePath("/portal");
  if (error) return back("error", error);
  back("ok", "Pago registrado.");
}

/** Rechaza un «Ya pagué» (el comprobante no corresponde o el pago no llegó). */
export async function rejectNoticeAction(noticeId: number): Promise<void> {
  const user = await requirePermission("facturacion.cobros");
  const [n] = await db.select().from(paymentNotices).where(eq(paymentNotices.id, noticeId)).limit(1);
  if (!n || n.status !== "pendiente") return back("error", "Ese aviso ya fue atendido.");
  if (!(await canWriteInvoice(user, n.invoiceId))) return back("error", ACCESS_DENIED);
  await db.update(paymentNotices).set({ status: "rechazado", handledById: user.id, handledAt: new Date() }).where(and(eq(paymentNotices.id, noticeId), eq(paymentNotices.status, "pendiente")));
  revalidatePath("/pendientes");
  revalidatePath("/portal");
  back("ok", "Aviso rechazado.");
}
