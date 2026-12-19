import { NextResponse } from "next/server";
import { consumeQuota } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/security-log";
import { roomForToken } from "@/lib/video";
import { guestMayEnter, VIDEO_COOKIE } from "@/lib/video-core";

export const dynamic = "force-dynamic";

/**
 * El enlace que recibe el cliente (/cita/entrar?t=…): si es válido, se guarda en una cookie propia de la cita y se
 * redirige a /cita, de modo que el token no queda en la barra de direcciones ni en el historial.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const { ip } = await requestMeta();
  // Redirecciones RELATIVAS: detrás del proxy de Render, req.url lleva el host interno.
  if (await consumeQuota(`video-enter|${ip}`, 60, 10)) return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/cita/caducado" } });
  const room = await roomForToken(token);
  if (!room || !guestMayEnter(room, new Date())) return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/cita/caducado" } });
  const res = new NextResponse(null, { status: 303, headers: { ...headers, Location: "/cita" } });
  const maxAge = Math.max(60, Math.min(12 * 3600, Math.floor((room.linkExpiresAt.getTime() - Date.now()) / 1000)));
  res.cookies.set(VIDEO_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge });
  return res;
}
