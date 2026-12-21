import { NextResponse } from "next/server";
import { shareForToken } from "@/lib/video-share";
import { SHARE_COOKIE, SHARE_SESSION_SECONDS, SHARE_UNLOCK_COOKIE } from "@/lib/video-share-core";

export const dynamic = "force-dynamic";

/**
 * El enlace que recibe el cliente (/grabacion/entrar?t=…): si es válido se guarda en una cookie propia y se
 * redirige a /grabacion, de modo que el token no queda en la barra de direcciones ni en el historial.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const found = await shareForToken(token);
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  // Redirecciones RELATIVAS: detrás del proxy de Render, req.url lleva el host interno.
  if (!found) return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/grabacion/caducado" } });
  const res = new NextResponse(null, { status: 303, headers: { ...headers, Location: "/grabacion" } });
  res.cookies.set(SHARE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SHARE_SESSION_SECONDS });
  res.cookies.delete(SHARE_UNLOCK_COOKIE); // un enlace nuevo siempre vuelve a pedir la contraseña
  return res;
}
