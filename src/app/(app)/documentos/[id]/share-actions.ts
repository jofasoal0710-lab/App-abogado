"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { documents, videoShares } from "@/db/schema";
import { getWritableMatter } from "@/lib/matter-write";
import { str } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getReminderConfig } from "@/lib/reminders/config";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { newSharePassword } from "@/lib/video-share";
import { cleanShareLabel, shareDays } from "@/lib/video-share-core";
import { hashRoomToken, newRoomToken } from "@/lib/video-token";

export type ShareState = { error?: string; link?: string; password?: string; days?: number; label?: string } | undefined;

const DENIED = "No tienes permiso para compartir grabaciones de este expediente.";

async function authorize(documentId: number) {
  const user = await requireUser();
  if (!can(user, "videocitas.usar")) return null;
  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId)).limit(1);
  if (!doc || doc.category !== "Cita en video") return null;
  const matter = await getWritableMatter(user, doc.matterId);
  return matter ? { user, doc, matter } : null;
}

/** Crea un enlace (con contraseña opcional) para que un cliente vea la grabación hasta una fecha. Se muestra una sola vez. */
export async function createShareAction(documentId: number, _prev: ShareState, formData: FormData): Promise<ShareState> {
  const a = await authorize(documentId);
  if (!a) return { error: DENIED };
  const label = cleanShareLabel(str(formData, "label"));
  if (!label) return { error: "Escribe a quién va dirigido el enlace (por ejemplo, el nombre del cliente)." };
  const days = shareDays(str(formData, "days"));
  if (days === null) return { error: "La validez debe ser de 1 a 30 días." };
  const withPassword = formData.get("password") === "on";

  const token = newRoomToken();
  const pw = withPassword ? await newSharePassword() : null;
  const [row] = await db
    .insert(videoShares)
    .values({ documentId, tokenHash: hashRoomToken(token), passwordHash: pw?.hash ?? null, label, expiresAt: new Date(Date.now() + days * 86_400_000), createdById: a.user.id })
    .returning({ id: videoShares.id });
  const { ip } = await requestMeta();
  await logSecurityEvent("video_enlace_grabacion", { actorId: a.user.id, ip, detail: `Grabación #${documentId} · expediente ${a.matter.number} · para «${label}» · ${days} d · ${pw ? "con contraseña" : "sin contraseña"} (#${row.id})` });
  revalidatePath(`/documentos/${documentId}`);
  return { link: `${getReminderConfig().appUrl.replace(/\/$/, "")}/grabacion/entrar?t=${token}`, password: pw?.shown, days, label };
}

/** Revoca un enlace: deja de funcionar al instante. */
export async function revokeShareAction(shareId: number): Promise<{ error?: string }> {
  const [share] = await db.select().from(videoShares).where(eq(videoShares.id, shareId)).limit(1);
  const a = share ? await authorize(share.documentId) : null;
  if (!share || !a) return { error: DENIED };
  await db.update(videoShares).set({ revokedAt: new Date() }).where(and(eq(videoShares.id, shareId), isNull(videoShares.revokedAt)));
  const { ip } = await requestMeta();
  await logSecurityEvent("video_enlace_grabacion_revocado", { actorId: a.user.id, ip, detail: `Grabación #${share.documentId} · enlace «${share.label}» (#${share.id})` });
  revalidatePath(`/documentos/${share.documentId}`);
  return {};
}
