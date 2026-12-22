import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { documents, signatureRequests } from "@/db/schema";
import { MAX_VIEW_BYTES } from "./doc-viewer";
import { SIGN_COOKIE, SIGN_UNLOCK_COOKIE, looksLikeSignToken, signStatus } from "./signature-core";
import { readStoredFile } from "./storage";
import { hashRoomToken } from "./video-token";

export type SignRequest = typeof signatureRequests.$inferSelect;
export type SignDoc = typeof documents.$inferSelect;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET no está definido");
  return s;
}

/** Prueba de que la contraseña se puso bien: depende del hash guardado, así que revocar o cambiar la anula. */
export const unlockProofFor = (r: Pick<SignRequest, "id" | "passwordHash">) => createHmac("sha256", secret()).update(`firma|${r.id}|${r.passwordHash}`).digest("base64url");

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Huella del cliente para el registro: no se guarda la dirección IP, solo su hash con la clave de la app. */
export const hashIp = (ip: string) => createHmac("sha256", secret()).update(`ip|${ip}`).digest("hex").slice(0, 32);

/** Huella (SHA-256) de un documento guardado; null si no se puede leer. */
export async function documentHash(storageKey: string): Promise<string | null> {
  const data = await readStoredFile(storageKey, MAX_VIEW_BYTES);
  return data ? createHash("sha256").update(data).digest("hex") : null;
}

/** El enlace por su token: solo si existe, no está revocado, no caducó ni se firmó ya. */
export async function requestForToken(token: string, now = new Date()): Promise<SignRequest | null> {
  if (!looksLikeSignToken(token)) return null;
  const [r] = await db.select().from(signatureRequests).where(eq(signatureRequests.tokenHash, hashRoomToken(token))).limit(1);
  return r && signStatus(r, now) === "pendiente" ? r : null;
}

/** La solicitud actual según las cookies del cliente (también si ya firmó, para mostrar la constancia). */
export async function currentSignRequest(): Promise<{ request: SignRequest; unlocked: boolean; signed: boolean } | null> {
  const jar = await cookies();
  const token = jar.get(SIGN_COOKIE)?.value ?? "";
  if (!looksLikeSignToken(token)) return null;
  const [r] = await db.select().from(signatureRequests).where(eq(signatureRequests.tokenHash, hashRoomToken(token))).limit(1);
  if (!r) return null;
  const st = signStatus(r, new Date());
  if (st === "revocada" || st === "caducada") return null;
  const unlocked = same(jar.get(SIGN_UNLOCK_COOKIE)?.value ?? "", unlockProofFor(r));
  return { request: r, unlocked, signed: st === "firmada" };
}

export async function documentOf(r: Pick<SignRequest, "documentId">): Promise<SignDoc | null> {
  if (!r.documentId) return null;
  const [d] = await db.select().from(documents).where(eq(documents.id, r.documentId)).limit(1);
  return d ?? null;
}
