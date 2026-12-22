"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { documents, signatureRequests } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { str } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { viewKind } from "@/lib/doc-viewer";
import { can } from "@/lib/permissions";
import { getReminderConfig } from "@/lib/reminders/config";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { documentHash } from "@/lib/signature";
import { cleanSignTitle, signDays } from "@/lib/signature-core";
import { newSharePassword } from "@/lib/video-share";
import { hashRoomToken, newRoomToken } from "@/lib/video-token";

export type SignCreateState = { error?: string; link?: string; password?: string; days?: number; title?: string } | undefined;
const DENIED = "No tienes permiso para pedir firmas en este expediente.";

/** Crea el enlace (con contraseña) para que el cliente lea y firme desde su teléfono. Se muestra una sola vez. */
export async function createSignatureAction(matterId: number, _prev: SignCreateState, formData: FormData): Promise<SignCreateState> {
  const user = await requireUser();
  if (!can(user, "clientes.gestionar")) return { error: DENIED };
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  const title = cleanSignTitle(str(formData, "title"));
  if (!title) return { error: "Escribe qué se firma (por ejemplo, «Poder especial judicial»), de 3 a 120 caracteres." };
  const days = signDays(str(formData, "days"));
  if (days === null) return { error: "La validez debe ser de 1 a 30 días." };

  let documentId: number | null = null;
  let hash: string | null = null;
  const rawDoc = str(formData, "documentId");
  if (rawDoc) {
    const id = Number(rawDoc);
    const [d] = Number.isInteger(id) ? await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.matterId, matterId))).limit(1) : [];
    if (!d) return { error: "Ese documento no es de este expediente." };
    const kind = viewKind(d.name);
    if (kind !== "pdf" && kind !== "image") return { error: "Solo se pueden pedir firmas sobre un PDF o una imagen: el cliente tiene que poder leerlo en su teléfono." };
    hash = await documentHash(d.storageKey);
    if (!hash) return { error: "No se pudo leer el documento. Intenta de nuevo." };
    documentId = d.id;
  }

  const token = newRoomToken();
  const pw = await newSharePassword();
  const [row] = await db
    .insert(signatureRequests)
    .values({ matterId, documentId, title, documentHash: hash, tokenHash: hashRoomToken(token), passwordHash: pw.hash, expiresAt: new Date(Date.now() + days * 86_400_000), createdById: user.id })
    .returning({ id: signatureRequests.id });
  const { ip } = await requestMeta();
  await logSecurityEvent("firma_solicitada", { actorId: user.id, ip, detail: `Expediente ${matter.number} · «${title}» (#${row.id})${documentId ? ` · documento #${documentId}` : ""}` });
  revalidatePath(`/expedientes/${matterId}/firmas`);
  return { link: `${getReminderConfig().appUrl.replace(/\/$/, "")}/firmar/entrar?t=${token}`, password: pw.shown, days, title };
}

/** Revoca un enlace de firma: deja de funcionar al instante (una firma ya hecha se conserva). */
export async function revokeSignatureAction(requestId: number): Promise<void> {
  const user = await requireUser();
  const [r] = await db.select().from(signatureRequests).where(eq(signatureRequests.id, requestId)).limit(1);
  if (!r || !can(user, "clientes.gestionar")) return;
  const matter = await getAccessibleMatter(user, r.matterId);
  if (!matter) return;
  await db.update(signatureRequests).set({ revokedAt: new Date() }).where(and(eq(signatureRequests.id, requestId), isNull(signatureRequests.revokedAt), isNull(signatureRequests.signedAt)));
  const { ip } = await requestMeta();
  await logSecurityEvent("firma_revocada", { actorId: user.id, ip, detail: `Expediente ${matter.number} · «${r.title}» (#${r.id})` });
  revalidatePath(`/expedientes/${r.matterId}/firmas`);
}
