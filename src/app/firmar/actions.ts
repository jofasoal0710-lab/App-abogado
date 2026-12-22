"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { documents, signatureRequests } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { currentSignRequest, documentHash, hashIp, unlockProofFor } from "@/lib/signature";
import { SIGN_PASSWORD_TRIES, SIGN_SESSION_SECONDS, SIGN_UNLOCK_COOKIE, cleanIdLast4, cleanSignerName, parseSignaturePng } from "@/lib/signature-core";
import { checkSharePassword } from "@/lib/video-share";

export type FirmarState = { error?: string } | undefined;

/** El cliente escribe la contraseña que le dio el despacho. Los intentos se limitan; tras 10 fallos el enlace se bloquea. */
export async function unlockSignAction(_prev: FirmarState, formData: FormData): Promise<FirmarState> {
  const cur = await currentSignRequest();
  if (!cur || cur.signed) redirect("/firmar");
  if (cur.unlocked) redirect("/firmar");
  const r = cur.request;
  const { ip } = await requestMeta();
  const tooMany = (await consumeQuota(`firma:${r.id}`, SIGN_PASSWORD_TRIES, 15)) || (await consumeQuota(`firma-ip:${ip ?? "?"}`, SIGN_PASSWORD_TRIES * 3, 15));
  if (tooMany) return { error: "Demasiados intentos. Espera unos minutos o pide ayuda al despacho." };
  if (!(await checkSharePassword(String(formData.get("password") ?? ""), r.passwordHash))) {
    const [u] = await db.update(signatureRequests).set({ failedAttempts: sql`${signatureRequests.failedAttempts} + 1` }).where(eq(signatureRequests.id, r.id)).returning({ n: signatureRequests.failedAttempts });
    if ((u?.n ?? 0) >= 10) await db.update(signatureRequests).set({ revokedAt: new Date() }).where(and(eq(signatureRequests.id, r.id), isNull(signatureRequests.signedAt)));
    await logSecurityEvent("firma_clave_mal", { ip, detail: `«${r.title}» (#${r.id})` });
    return { error: (u?.n ?? 0) >= 10 ? "El enlace se bloqueó por demasiados intentos. Pide uno nuevo al despacho." : "La contraseña no es correcta. Revísala y vuelve a intentar." };
  }
  (await cookies()).set(SIGN_UNLOCK_COOKIE, unlockProofFor(r), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SIGN_SESSION_SECONDS });
  redirect("/firmar");
}

/** El cliente firma: nombre, últimos 4 dígitos de la cédula, trazo y aceptación. Solo se firma una vez. */
export async function signAction(_prev: FirmarState, formData: FormData): Promise<FirmarState> {
  const cur = await currentSignRequest();
  if (!cur || !cur.unlocked) return { error: "Tu enlace caducó o falta la contraseña. Vuelve a abrir el enlace que te mandó el despacho." };
  if (cur.signed) return { error: "Este documento ya fue firmado." };
  const r = cur.request;
  const name = cleanSignerName(String(formData.get("name") ?? ""));
  if (!name) return { error: "Escribe tu nombre completo, con nombre y apellido." };
  const last4 = cleanIdLast4(String(formData.get("idLast4") ?? ""));
  if (!last4) return { error: "Escribe los últimos 4 números de tu cédula." };
  if (formData.get("accept") !== "on") return { error: "Marca la casilla para confirmar que aceptas firmar." };
  const strokes = Number(formData.get("strokes") ?? 0);
  const png = parseSignaturePng(String(formData.get("signature") ?? ""));
  if (!png || !(strokes >= 1)) return { error: "Dibuja tu firma en el recuadro." };
  const { ip, userAgent } = await requestMeta();
  if (await consumeQuota(`firma-sign|${r.id}`, 10, 60)) return { error: "Demasiados intentos. Espera unos minutos." };

  if (r.documentId) {
    const [d] = await db.select().from(documents).where(eq(documents.id, r.documentId)).limit(1);
    const hash = d ? await documentHash(d.storageKey) : null;
    if (!d || !hash || hash !== r.documentHash) return { error: "El documento cambió desde que te enviaron el enlace. Pide uno nuevo al despacho." };
  }
  const [done] = await db
    .update(signatureRequests)
    .set({ signedAt: new Date(), signerName: name, signerIdLast4: last4, signaturePng: png.base64, signedIpHash: hashIp(ip ?? "?"), signedUserAgent: (userAgent ?? "").slice(0, 300) || null })
    .where(and(eq(signatureRequests.id, r.id), isNull(signatureRequests.signedAt), isNull(signatureRequests.revokedAt)))
    .returning({ id: signatureRequests.id });
  if (!done) return { error: "Este documento ya fue firmado o el enlace se revocó." };
  await logSecurityEvent("firma_realizada", { ip, detail: `«${r.title}» (#${r.id}) · firmó ${name} (cédula …${last4})` });
  redirect("/firmar");
}
