"use server";

import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { demandAnalyses, documentRequestItems, documentRequests, documents, invoices, matters, paymentNotices, portalMessages } from "@/db/schema";
import type { DemandAnalysis } from "@/lib/demand-analysis";
import { answeredCount, mergeClientAnswers, sanitizeClientAnswers } from "@/lib/demand-client-answers";
import { netTotal } from "@/lib/invoice-queries";
import { parseMoneyToCents } from "@/lib/money";
import { cleanMessage, cleanReference, MESSAGES_PER_DAY, NOTICES_PER_DAY } from "@/lib/portal-extra-core";
import { payments } from "@/db/schema";
import { indexSoon } from "@/lib/document-index";
import { PORTAL_UPLOADS_PER_DAY } from "@/lib/document-requests";
import { checkIntakeFile, magicMatches } from "@/lib/intake";
import { getPortalSession } from "@/lib/portal";
import { PORTAL_COOKIE } from "@/lib/portal-core";
import { consumeQuota } from "@/lib/rate-limit";
import { deleteFile, saveServerFile } from "@/lib/storage";

/** Cierra la sesión del portal en este navegador (el enlace sigue valiendo hasta que caduque). */
export async function portalLogoutAction() {
  (await cookies()).delete(PORTAL_COOKIE);
  redirect("/portal/salida");
}

export type PortalUploadState = { error?: string; ok?: string } | undefined;

/**
 * El cliente sube un documento que el despacho le pidió. Solo vale para pedidos abiertos de SUS
 * expedientes compartidos; se comprueba el tipo real del archivo y hay un tope diario por enlace.
 */
export async function portalUploadAction(itemId: number, _prev: PortalUploadState, formData: FormData): Promise<PortalUploadState> {
  const s = await getPortalSession();
  if (!s) return { error: "Tu enlace caducó o fue revocado. Pide uno nuevo al despacho." };
  const [item] = await db
    .select({ id: documentRequestItems.id, label: documentRequestItems.label, received: documentRequestItems.receivedAt, matterId: matters.id })
    .from(documentRequestItems)
    .innerJoin(documentRequests, eq(documentRequests.id, documentRequestItems.requestId))
    .innerJoin(matters, eq(matters.id, documentRequests.matterId))
    .where(and(eq(documentRequestItems.id, itemId), isNull(documentRequests.closedAt), eq(matters.clientId, s.clientId), eq(matters.portalShared, true)))
    .limit(1);
  if (!item) return { error: "Este pedido ya no está disponible." };
  if (item.received) return { error: "Ese documento ya se recibió. Si quieres cambiarlo, comunícate con el despacho." };

  const f = formData.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Elige el archivo que quieres enviar." };
  const c = checkIntakeFile(f.name, f.size);
  if (!c.ok) return { error: c.error };
  const data = Buffer.from(await f.arrayBuffer());
  if (!magicMatches(c.mimeType, data.subarray(0, 16))) return { error: `«${c.name}» no parece ser un archivo del tipo que indica su nombre.` };
  if (await consumeQuota(`portal-upload|${s.linkId}`, PORTAL_UPLOADS_PER_DAY, 24 * 60)) {
    return { error: "Hoy ya se enviaron muchos archivos desde este enlace. Inténtalo mañana o comunícate con el despacho." };
  }

  let key: string | null = null;
  try {
    key = await saveServerFile(data, c.name, c.mimeType);
    const docId = await db.transaction(async (tx) => {
      // Se vuelve a comprobar dentro de la transacción: dos envíos a la vez no crean dos documentos.
      const [locked] = await tx.select({ received: documentRequestItems.receivedAt }).from(documentRequestItems).where(eq(documentRequestItems.id, item.id)).for("update");
      if (!locked || locked.received) return null;
      const [d] = await tx
        .insert(documents)
        .values({ matterId: item.matterId, name: c.name, category: "Aportado por el cliente", mimeType: c.mimeType, sizeBytes: data.length, storageKey: key!, portalShared: true, uploadedById: null })
        .returning({ id: documents.id });
      await tx.update(documentRequestItems).set({ documentId: d.id, receivedAt: new Date() }).where(eq(documentRequestItems.id, item.id));
      return d.id;
    });
    if (docId === null) {
      await deleteFile(key).catch(() => undefined);
      return { error: "Ese documento ya se recibió." };
    }
    indexSoon([docId]);
  } catch (err) {
    if (key) await deleteFile(key).catch(() => undefined);
    console.error("[portal] No se pudo guardar un documento del cliente:", err);
    return { error: "No se pudo enviar el archivo por un problema técnico. Inténtalo de nuevo en unos minutos." };
  }
  revalidatePath("/portal");
  return { ok: `Recibido: «${item.label}». Gracias.` };
}

export type PortalFormState = { error?: string; ok?: string } | undefined;

/** El cliente escribe al despacho sobre uno de SUS expedientes compartidos. */
export async function portalSendMessageAction(matterId: number, _prev: PortalFormState, formData: FormData): Promise<PortalFormState> {
  const s = await getPortalSession();
  if (!s) return { error: "Tu enlace caducó o fue revocado. Pide uno nuevo al despacho." };
  const body = cleanMessage(String(formData.get("body") ?? ""));
  if (!body) return { error: "Escribe tu mensaje (hasta 2 000 caracteres)." };
  const [m] = await db.select({ id: matters.id }).from(matters).where(and(eq(matters.id, matterId), eq(matters.clientId, s.clientId), eq(matters.portalShared, true))).limit(1);
  if (!m) return { error: "Este expediente ya no está disponible." };
  if (await consumeQuota(`portal-msg|${s.linkId}`, MESSAGES_PER_DAY, 24 * 60)) return { error: "Hoy ya enviaste muchos mensajes. Inténtalo mañana o llama al despacho." };
  await db.insert(portalMessages).values({ matterId: m.id, clientId: s.clientId, fromSide: "cliente", body });
  revalidatePath("/portal");
  revalidatePath("/pendientes");
  return { ok: "Mensaje enviado. El despacho lo verá en cuanto entre a la aplicación." };
}

const ALREADY_NOTIFIED = "Ya enviaste un aviso de pago de esta factura; el despacho lo está revisando.";

/** «Ya pagué»: el cliente avisa de un pago con su comprobante; el despacho lo confirma antes de registrarlo. */
export async function portalPaymentNoticeAction(invoiceId: number, _prev: PortalFormState, formData: FormData): Promise<PortalFormState> {
  const s = await getPortalSession();
  if (!s) return { error: "Tu enlace caducó o fue revocado. Pide uno nuevo al despacho." };
  const reference = cleanReference(String(formData.get("reference") ?? ""));
  if (!reference) return { error: "Escribe el número de comprobante (de 4 a 40 caracteres)." };
  const amount = parseMoneyToCents(String(formData.get("amount") ?? ""));
  if (amount === null || amount <= 0) return { error: "El monto no es válido." };
  const [inv] = await db.select({ id: invoices.id, clientId: invoices.clientId, status: invoices.status, kind: invoices.kind }).from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  if (!inv || inv.clientId !== s.clientId || inv.status !== "emitida" || inv.kind !== "factura") return { error: "Esa factura ya no está disponible." };
  const total = (await netTotal(db, inv.id)) ?? 0;
  const paid = (await db.select({ a: payments.amountCents }).from(payments).where(eq(payments.invoiceId, inv.id))).reduce((n, x) => n + x.a, 0);
  if (amount > Math.max(0, total - paid)) return { error: "El monto es mayor que lo que debes de esta factura." };
  const [open] = await db.select({ id: paymentNotices.id }).from(paymentNotices).where(and(eq(paymentNotices.invoiceId, inv.id), eq(paymentNotices.status, "pendiente"))).limit(1);
  if (open) return { error: ALREADY_NOTIFIED };
  if (await consumeQuota(`portal-notice|${s.linkId}`, NOTICES_PER_DAY, 24 * 60)) return { error: "Hoy ya enviaste varios avisos. Inténtalo mañana o llama al despacho." };
  const note = String(formData.get("note") ?? "").replace(/[<>\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const saved = await db.transaction(async (tx) => {
    // Se bloquea la factura y se vuelve a mirar: dos envíos a la vez (dos dispositivos) no crean dos avisos.
    await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, inv.id)).for("update");
    const [again] = await tx.select({ id: paymentNotices.id }).from(paymentNotices).where(and(eq(paymentNotices.invoiceId, inv.id), eq(paymentNotices.status, "pendiente"))).limit(1);
    if (again) return false;
    await tx.insert(paymentNotices).values({ invoiceId: inv.id, clientId: s.clientId, amountCents: amount, reference, note });
    return true;
  });
  if (!saved) return { error: ALREADY_NOTIFIED };
  revalidatePath("/portal");
  revalidatePath("/pendientes");
  return { ok: "Aviso enviado. Cuando el despacho confirme el pago, la factura se marcará como pagada." };
}

const DEMAND_ANSWERS_PER_DAY = 30;

/** El cliente responde, hecho por hecho, lo que dice la demanda que recibió. Solo en sus expedientes compartidos y con el cuestionario publicado. */
export async function portalDemandAnswersAction(analysisId: number, _prev: PortalFormState, formData: FormData): Promise<PortalFormState> {
  const s = await getPortalSession();
  if (!s) return { error: "Tu enlace caducó o fue revocado. Pide uno nuevo al despacho." };
  const [row] = await db
    .select({ id: demandAnalyses.id, matterId: demandAnalyses.matterId, analysis: demandAnalyses.analysis, clientAnswers: demandAnalyses.clientAnswers })
    .from(demandAnalyses)
    .innerJoin(matters, eq(matters.id, demandAnalyses.matterId))
    .where(and(eq(demandAnalyses.id, analysisId), eq(demandAnalyses.shareWithClient, true), eq(matters.clientId, s.clientId), eq(matters.portalShared, true)))
    .limit(1);
  if (!row) return { error: "Esta lista de preguntas ya no está disponible." };
  if (await consumeQuota(`portal-demanda|${s.linkId}`, DEMAND_ANSWERS_PER_DAY, 24 * 60)) return { error: "Hoy ya enviaste varias veces tus respuestas. Inténtalo mañana o llama al despacho." };
  const analysis = row.analysis as DemandAnalysis;
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("answers") ?? "{}"));
  } catch {
    return { error: "No se pudieron leer tus respuestas." };
  }
  const incoming = sanitizeClientAnswers(raw, analysis);
  if (!Object.keys(incoming).length) return { error: "Marca al menos una respuesta antes de enviar." };
  const merged = mergeClientAnswers(row.clientAnswers, incoming);
  await db.transaction(async (tx) => {
    await tx.update(demandAnalyses).set({ clientAnswers: merged, updatedAt: new Date() }).where(eq(demandAnalyses.id, row.id));
    await tx.insert(portalMessages).values({
      matterId: row.matterId,
      clientId: s.clientId,
      fromSide: "cliente",
      body: `Respondí ${answeredCount(merged, analysis)} de ${analysis.facts.length} hechos de la demanda en el portal.`,
    });
  });
  revalidatePath("/portal");
  revalidatePath("/pendientes");
  revalidatePath(`/expedientes/${row.matterId}/contestar/${row.id}`);
  return { ok: "Respuestas enviadas. El despacho las verá en cuanto entre a la aplicación. Puedes volver a editarlas." };
}
