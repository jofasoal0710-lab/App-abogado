import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, matterFeedback, matters } from "@/db/schema";
import { config } from "./config";
import { feedbackMessage, feedbackStatus, type FeedbackStatus } from "./feedback-core";
import { decryptSecret } from "./mfa";
import { getReminderConfig } from "./reminders/config";
import { waLink } from "./video-sched";
import { hashRoomToken } from "./video-token";

export const feedbackLink = (token: string) => `${getReminderConfig().appUrl.replace(/\/$/, "")}/opinion?t=${token}`;

/** Cliente del expediente: primer nombre (solo personas físicas) y teléfono para el WhatsApp. */
export async function feedbackGuest(matterId: number): Promise<{ greet: string | null; phone: string | null }> {
  const [row] = await db.select({ name: clients.name, type: clients.type, phone: clients.phone }).from(matters).innerJoin(clients, eq(clients.id, matters.clientId)).where(eq(matters.id, matterId)).limit(1);
  if (!row) return { greet: null, phone: null };
  const first = row.type === "persona" ? row.name.trim().split(/\s+/)[0] : "";
  return { greet: first || null, phone: row.phone };
}

export type MatterFeedbackView = {
  state: "ninguna" | FeedbackStatus;
  link?: string;
  message?: string;
  waHref?: string;
  rating?: number;
  comment?: string | null;
  answeredAt?: string;
  expiresAt?: string;
};

/** Lo que se muestra en el expediente cerrado: la última opinión pedida (el enlace solo mientras esté pendiente). */
export async function loadMatterFeedback(matterId: number): Promise<MatterFeedbackView> {
  const [r] = await db.select().from(matterFeedback).where(eq(matterFeedback.matterId, matterId)).orderBy(desc(matterFeedback.id)).limit(1);
  if (!r) return { state: "ninguna" };
  const state = feedbackStatus(r);
  if (state === "contestada") return { state, rating: r.rating ?? undefined, comment: r.comment, answeredAt: r.answeredAt?.toISOString() };
  if (state === "caducada") return { state, expiresAt: r.expiresAt.toISOString() };
  const token = decryptSecret(r.tokenEnc);
  if (!token) return { state: "caducada" };
  const g = await feedbackGuest(matterId);
  const link = feedbackLink(token);
  const message = feedbackMessage({ guest: g.greet, firm: config.firmName, link });
  return { state, link, message, waHref: waLink(message, g.phone), expiresAt: r.expiresAt.toISOString() };
}

/** La opinión por su token (solo si existe, no se contestó y no caducó). */
export async function pendingFeedbackForToken(token: string) {
  const [r] = await db.select().from(matterFeedback).where(eq(matterFeedback.tokenHash, hashRoomToken(token))).limit(1);
  return r && feedbackStatus(r) === "pendiente" ? r : null;
}
