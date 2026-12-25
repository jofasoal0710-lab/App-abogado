"use server";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { matterFeedback } from "@/db/schema";
import { cleanComment, cleanRating, looksLikeFeedbackToken } from "@/lib/feedback-core";
import { pendingFeedbackForToken } from "@/lib/feedback";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";

export type OpinionState = { error?: string; done?: boolean } | undefined;

/** El cliente deja sus estrellas y un comentario opcional. Solo se contesta una vez por enlace. */
export async function sendOpinionAction(_prev: OpinionState, formData: FormData): Promise<OpinionState> {
  const token = String(formData.get("t") ?? "");
  const { ip } = await requestMeta();
  if (await consumeQuota(`opinion|${ip}`, 20, 10)) return { error: "Demasiados intentos. Espera unos minutos." };
  if (!looksLikeFeedbackToken(token)) return { error: "Este enlace ya no es válido." };
  const rating = cleanRating(formData.get("rating"));
  if (rating === null) return { error: "Elige de 1 a 5 estrellas." };
  const r = await pendingFeedbackForToken(token);
  if (!r) return { error: "Este enlace ya se usó o caducó." };
  const done = await db
    .update(matterFeedback)
    .set({ rating, comment: cleanComment(formData.get("comment")), answeredAt: new Date() })
    .where(and(eq(matterFeedback.id, r.id), isNull(matterFeedback.answeredAt)))
    .returning({ id: matterFeedback.id });
  if (!done[0]) return { error: "Este enlace ya se usó." };
  await logSecurityEvent("opinion_recibida", { ip, detail: `Expediente #${r.matterId} · ${rating} estrellas` });
  return { done: true };
}
