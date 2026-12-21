import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videoSignals } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { roomView, signalsFor, touchSeen } from "@/lib/video";
import { isSignalKind, validSignalPayload } from "@/lib/video-core";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * Consulta periódica de cada navegador: devuelve el estado de la sala y las señales nuevas de la otra parte.
 * Así los dos navegadores negocian la conexión sin que el servidor tenga que mantener sockets abiertos.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { needOpen: false, guestNeedsPeer: false });
  if ("res" in g) return g.res;
  const { actor } = g;
  // Si la cita terminó, solo se informa de eso (el cliente puede seguir consultando con su cookie, sin más permisos).
  if (actor.room.status !== "abierta") return json({ state: { status: actor.room.status }, signals: [] });
  if (actor.side === "guest" && actor.room.guestPeerId !== req.headers.get("x-peer")) {
    return json({ error: "Tu lugar en la cita ya no está activo. Vuelve a entrar con tu enlace.", rejoin: true }, 403);
  }
  const after = Math.max(0, Number(new URL(req.url).searchParams.get("after")) || 0);
  await touchSeen(actor);
  const [state, signals] = await Promise.all([roomView(actor), signalsFor(actor.room.id, actor.side, after)]);
  return json({ state, signals });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req);
  if ("res" in g) return g.res;
  const { actor } = g;
  const body = await readJson<{ kind?: unknown; payload?: unknown }>(req);
  if (!body || !isSignalKind(body.kind) || !validSignalPayload(body.payload)) return json({ error: "Señal no válida." }, 400);
  if (await consumeQuota(`video|${actor.room.id}|${actor.side}`, 800, 10)) return json({ error: "Demasiadas señales. Vuelve a cargar la página." }, 429);
  // Una nueva oferta o respuesta deja sin efecto las anteriores del mismo tipo (se renegocia desde cero).
  if (body.kind === "offer" || body.kind === "answer") {
    await db.delete(videoSignals).where(and(eq(videoSignals.roomId, actor.room.id), eq(videoSignals.side, actor.side), sql`${videoSignals.kind} in ('offer','answer','ice')`));
  }
  // Una oferta nueva empieza la negociación de cero: lo que la otra parte mandó para la oferta anterior ya no sirve.
  if (body.kind === "offer") {
    await db.delete(videoSignals).where(and(eq(videoSignals.roomId, actor.room.id), sql`${videoSignals.side} <> ${actor.side}`, sql`${videoSignals.kind} in ('answer','ice')`));
  }
  const [row] = await db.insert(videoSignals).values({ roomId: actor.room.id, side: actor.side, kind: body.kind, payload: body.payload }).returning({ id: videoSignals.id });
  return json({ id: row.id });
}
