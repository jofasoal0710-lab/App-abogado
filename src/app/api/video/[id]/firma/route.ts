import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { signatureRequests } from "@/db/schema";
import { decryptSecret } from "@/lib/mfa";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { unlockProofFor } from "@/lib/signature";
import { SIGN_COOKIE, SIGN_SESSION_SECONDS, SIGN_UNLOCK_COOKIE, looksLikeSignToken, signStatus } from "@/lib/signature-core";
import { guestMayAct } from "@/lib/video";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * El cliente abre, dentro de la cita, la firma que la abogada le pidió. Quien entró a la sala con su enlace ya está identificado,
 * así que aquí no se pide la contraseña: se deja listo el acceso a ESA solicitud y se pasa a /firmar (la misma pantalla de siempre).
 * Solo sirve mientras la cita siga abierta y la solicitud no haya caducado ni se haya revocado.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { host: false, guestNeedsPeer: false });
  if ("res" in g) return g.res;
  const { room } = g.actor;
  if (!guestMayAct(room, new URL(req.url).searchParams.get("p"))) return json({ error: "No encontrado" }, 404);
  const token = room.signTokenEnc ? decryptSecret(room.signTokenEnc) : null;
  if (!room.signRequestId || !token || !looksLikeSignToken(token)) return json({ error: "No encontrado" }, 404);
  const [r] = await db.select().from(signatureRequests).where(eq(signatureRequests.id, room.signRequestId)).limit(1);
  const st = r ? signStatus(r, new Date()) : null;
  if (!r || (st !== "pendiente" && st !== "firmada")) return json({ error: "No encontrado" }, 404);
  if (st === "pendiente") {
    const { ip } = await requestMeta();
    await logSecurityEvent("firma_abierta_en_cita", { ip, detail: `Cita #${room.id} · «${r.title}» (#${r.id})` });
  }
  const res = new NextResponse(null, { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", Location: "/firmar" } });
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SIGN_SESSION_SECONDS };
  res.cookies.set(SIGN_COOKIE, token, opts);
  res.cookies.set(SIGN_UNLOCK_COOKIE, unlockProofFor(r), opts);
  return res;
}
