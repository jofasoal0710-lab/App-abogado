import "server-only";
import { compare, hash } from "bcryptjs";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { documents, videoShares } from "@/db/schema";
import { SHARE_COOKIE, SHARE_UNLOCK_COOKIE, PASSWORD_ALPHABET, formatSharePassword, looksLikeShareToken, normalizeSharePassword, shareStatus } from "@/lib/video-share-core";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { hashRoomToken } from "@/lib/video-token";

export type Share = typeof videoShares.$inferSelect;
export type ShareDoc = typeof documents.$inferSelect;

/** Contraseña aleatoria de 10 caracteres legibles; devuelve la forma para mostrar y la que se guarda (hash). */
export async function newSharePassword(): Promise<{ shown: string; hash: string }> {
  let raw = "";
  for (let i = 0; i < 10; i++) raw += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  return { shown: formatSharePassword(raw), hash: await hash(raw, 10) };
}

export const checkSharePassword = (input: string, passwordHash: string) => compare(normalizeSharePassword(input), passwordHash);

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET no está definido");
  return s;
}

/** Prueba de que el cliente puso bien la contraseña: depende del hash guardado, así que revocar o cambiar la anula. */
export function unlockProof(share: Pick<Share, "id" | "passwordHash">): string {
  return createHmac("sha256", secret()).update(`rec|${share.id}|${share.passwordHash ?? ""}`).digest("base64url");
}

function sameProof(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type ShareLookup = { share: Share; doc: ShareDoc };

/** El enlace por su token (cookie o parámetro): solo si existe, no está revocado ni caducó y su documento sigue ahí. */
export async function shareForToken(token: string, now = new Date()): Promise<ShareLookup | null> {
  if (!looksLikeShareToken(token)) return null;
  const [row] = await db
    .select({ share: videoShares, doc: documents })
    .from(videoShares)
    .innerJoin(documents, eq(documents.id, videoShares.documentId))
    .where(eq(videoShares.tokenHash, hashRoomToken(token)))
    .limit(1);
  if (!row || shareStatus(row.share, now) !== "activo") return null;
  if (row.doc.category !== "Cita en video") return null;
  return row;
}

/** El enlace del cliente actual (según sus cookies): null si no hay, caducó o falta desbloquear con la contraseña. */
export async function currentShare(opts: { needUnlocked: boolean } = { needUnlocked: true }): Promise<(ShareLookup & { unlocked: boolean }) | null> {
  const jar = await cookies();
  const found = await shareForToken(jar.get(SHARE_COOKIE)?.value ?? "");
  if (!found) return null;
  const unlocked = !found.share.passwordHash || sameProof(jar.get(SHARE_UNLOCK_COOKIE)?.value ?? "", unlockProof(found.share));
  if (opts.needUnlocked && !unlocked) return null;
  return { ...found, unlocked };
}

export async function countShareView(shareId: number): Promise<void> {
  await db
    .update(videoShares)
    .set({ views: videoSharesViewsExpr(), lastViewedAt: new Date() })
    .where(and(eq(videoShares.id, shareId)));
}

import { sql } from "drizzle-orm";
const videoSharesViewsExpr = () => sql`${videoShares.views} + 1`;

/** Cuenta una vista cuando el cliente abre la página con la grabación (no cada tramo que pide el navegador) y la deja en el registro. */
export async function registerView(share: Pick<Share, "id" | "label">): Promise<void> {
  await countShareView(share.id);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_grabacion_vista", { ip, detail: `Enlace «${share.label}» (#${share.id})` });
}
