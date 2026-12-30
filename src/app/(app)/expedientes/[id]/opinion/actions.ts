"use server";

import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { matterFeedback } from "@/db/schema";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { FEEDBACK_DAYS, feedbackStatus } from "@/lib/feedback-core";
import { can } from "@/lib/permissions";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { encryptSecret } from "@/lib/mfa";
import { hashRoomToken, newRoomToken } from "@/lib/video-token";

/** Pide la opinión del cliente de un expediente ya cerrado: crea el enlace (vale 30 días). Si ya hay uno pendiente, no crea otro. */
export async function requestFeedbackAction(matterId: number): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!can(user, "clientes.gestionar")) return { error: "No tienes permiso para pedir la opinión de un cliente." };
  const matter = await getWritableMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  if (matter.status !== "cerrado" && matter.status !== "archivado") return { error: "La opinión se pide cuando el expediente ya está cerrado." };
  const [last] = await db.select().from(matterFeedback).where(eq(matterFeedback.matterId, matterId)).orderBy(desc(matterFeedback.id)).limit(1);
  if (last && feedbackStatus(last) === "pendiente") return { ok: "Ya hay un enlace pendiente." };
  const token = newRoomToken();
  await db.insert(matterFeedback).values({ matterId, tokenHash: hashRoomToken(token), tokenEnc: encryptSecret(token), createdById: user.id, expiresAt: new Date(Date.now() + FEEDBACK_DAYS * 86_400_000) });
  const { ip } = await requestMeta();
  await logSecurityEvent("opinion_solicitada", { actorId: user.id, ip, detail: `Expediente ${matter.number}` });
  revalidatePath(`/expedientes/${matterId}`);
  return { ok: "Enlace creado." };
}
