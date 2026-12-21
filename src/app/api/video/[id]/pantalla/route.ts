import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents, matters, videoRooms, writings } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { guard, json, readJson } from "@/lib/video-http";
import { clearSharing } from "@/lib/video";
import { SCOPE_MAX_IDS, type ShareScope } from "@/lib/video-screen-core";

export const dynamic = "force-dynamic";

/**
 * Presentar el expediente de la cita al cliente (pantalla). Solo la abogada, y solo ESE expediente: el servidor
 * entrega la lista de lo que puede mostrarse (el expediente y sus documentos y escritos) y registra cuándo empieza,
 * se bloquea o termina. Lo que ve el cliente es solo el marco que la abogada captura en su navegador.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g) return g.res;
  if (g.actor.side !== "host") return json({ error: "No permitido" }, 403);
  const matterId = g.actor.room.matterId;
  const [m] = await db.select({ number: matters.number }).from(matters).where(eq(matters.id, matterId)).limit(1);
  const [docs, wr] = await Promise.all([
    db.select({ id: documents.id }).from(documents).where(eq(documents.matterId, matterId)).orderBy(desc(documents.id)).limit(SCOPE_MAX_IDS),
    db.select({ id: writings.id }).from(writings).where(eq(writings.matterId, matterId)).orderBy(desc(writings.id)).limit(SCOPE_MAX_IDS),
  ]);
  const scope: ShareScope = { matterId, number: m?.number ?? String(matterId), docs: docs.map((d) => d.id), writings: wr.map((w) => w.id) };
  return json({ scope });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g) return g.res;
  const { actor } = g;
  if (actor.side !== "host") return json({ error: "No permitido" }, 403);
  const body = await readJson<{ action?: unknown; where?: unknown }>(req);
  if (!body || (body.action !== "iniciar" && body.action !== "detener" && body.action !== "bloqueo")) return json({ error: "Petición no válida." }, 400);
  if (await consumeQuota(`pant|${actor.room.id}`, 200, 10)) return json({ error: "Demasiados cambios. Espera un momento." }, 429);
  const room = actor.room;
  const { ip } = await requestMeta();
  const [m] = await db.select({ number: matters.number }).from(matters).where(eq(matters.id, room.matterId)).limit(1);
  const detail = `Cita #${room.id} · expediente ${m?.number ?? room.matterId}`;

  if (body.action === "iniciar") {
    const since = new Date();
    // Una sola cosa a la vez: al presentar la pantalla se deja de presentar el documento suelto.
    await db.update(videoRooms).set({ sharingSince: since, presentingDocumentId: null, presentingPage: 1, presentingSince: null, liveView: null, liveSince: null }).where(and(eq(videoRooms.id, room.id), eq(videoRooms.status, "abierta")));
    await logSecurityEvent("video_pantalla_iniciada", { actorId: actor.user.id, ip, detail });
    return json({ ok: true, since: since.toISOString() });
  }
  if (body.action === "detener") {
    const was = await clearSharing(room.id);
    if (was) await logSecurityEvent("video_pantalla_detenida", { actorId: actor.user.id, ip, detail });
    return json({ ok: true });
  }
  // «bloqueo»: la abogada abrió algo fuera del expediente; solo se anota el tipo de lugar, nunca el contenido.
  const where = typeof body.where === "string" ? body.where.replace(/[^\p{L}\p{N} ]/gu, "").slice(0, 60) : "";
  if (room.sharingSince) await logSecurityEvent("video_pantalla_bloqueada", { actorId: actor.user.id, ip, detail: `${detail} · intentó abrir ${where || "otra sección"}` });
  return json({ ok: true });
}
