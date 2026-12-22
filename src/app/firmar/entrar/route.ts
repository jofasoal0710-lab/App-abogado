import { NextResponse } from "next/server";
import { consumeQuota } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/security-log";
import { currentSignRequestForToken } from "@/lib/signature-token";
import { SIGN_COOKIE, SIGN_SESSION_SECONDS, SIGN_UNLOCK_COOKIE } from "@/lib/signature-core";

export const dynamic = "force-dynamic";

/** El enlace que recibe el cliente (/firmar/entrar?t=…): si es válido se guarda en una cookie y se pasa a /firmar, sin dejar el token en la barra de direcciones. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const { ip } = await requestMeta();
  // Redirecciones RELATIVAS: detrás del proxy de Render, req.url lleva el host interno.
  if (await consumeQuota(`firma-enter|${ip}`, 60, 10)) return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/firmar/caducado" } });
  if (!(await currentSignRequestForToken(token))) return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/firmar/caducado" } });
  const res = new NextResponse(null, { status: 303, headers: { ...headers, Location: "/firmar" } });
  res.cookies.set(SIGN_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SIGN_SESSION_SECONDS });
  res.cookies.delete(SIGN_UNLOCK_COOKIE);
  return res;
}
