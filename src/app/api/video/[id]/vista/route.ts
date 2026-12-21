import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matters, videoRooms } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { logRead } from "@/lib/read-audit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { clearLive, liveContent, liveSpecOf, pickableNotes } from "@/lib/video-live";
import { parseLiveSpec } from "@/lib/video-live-core";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * Vista del expediente en vivo (para presentar desde el teléfono, donde el navegador no puede capturar la pantalla).
 *  - GET: el cliente (y la abogada, para ver lo mismo) recibe el contenido de lo que se esté mostrando; sin nada
 *    activo, no recibe nada. Con ?opciones=1 la abogada recibe las notas que puede elegir.
 *  - POST: solo la abogada empieza, cambia o detiene la vista.
 * El contenido siempre sale del expediente de ESTA cita y solo de las partes elegidas.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req);
  if ("res" in g) return g.res;
  const { actor } = g;
  if (await consumeQuota(`vista-get|${actor.room.id}|${actor.side}`, 240, 5)) return json({ error: "Demasiadas consultas." }, 429);
  if (new URL(req.url).searchParams.get("opciones") === "1") {
    if (actor.side !== "host") return json({ error: "No permitido" }, 403);
    const [cur] = await db.select().from(videoRooms).where(eq(videoRooms.id, actor.room.id)).limit(1);
    return json({ notes: await pickableNotes(actor.room.matterId), current: cur ? liveSpecOf(cur) : null });
  }
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, actor.room.id)).limit(1);
  const spec = room ? liveSpecOf(room) : null;
  if (!room || !spec || room.status !== "abierta") return json({ live: null });
  const content = await liveContent(room, spec);
  return json({ live: content ? { since: room.liveSince!.toISOString(), spec, content } : null });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g) return g.res;
  const { actor } = g;
  if (actor.side !== "host") return json({ error: "No permitido" }, 403);
  const body = await readJson<{ stop?: unknown; sections?: unknown; noteIds?: unknown }>(req);
  if (!body) return json({ error: "Petición no válida." }, 400);
  if (await consumeQuota(`vista|${actor.room.id}`, 200, 10)) return json({ error: "Demasiados cambios. Espera un momento." }, 429);
  const room = actor.room;
  const { ip } = await requestMeta();
  const [m] = await db.select({ number: matters.number }).from(matters).where(eq(matters.id, room.matterId)).limit(1);
  const detail = `Cita #${room.id} · expediente ${m?.number ?? room.matterId}`;

  if (body.stop === true) {
    if (await clearLive(room.id)) await logSecurityEvent("video_vista_detenida", { actorId: actor.user.id, ip, detail });
    return json({ ok: true });
  }

  const spec = parseLiveSpec({ sections: body.sections, noteIds: body.noteIds });
  if (!spec) return json({ error: "Marca al menos una parte del expediente para mostrar (y, si eliges notas, cuáles)." }, 400);

  // Las notas deben ser de este expediente: lo que no lo sea se rechaza, no se ignora en silencio.
  const content = await liveContent(room, spec);
  if (!content) return json({ error: "No se encontró el expediente." }, 404);
  if (spec.sections.includes("notas") && (content.notas?.length ?? 0) !== spec.noteIds.length) return json({ error: "Alguna de las notas elegidas no es de este expediente." }, 400);

  const since = new Date();
  // Una sola cosa a la vez: al mostrar esta vista se deja de presentar un documento o la pantalla.
  await db
    .update(videoRooms)
    .set({ liveView: spec, liveSince: since, presentingDocumentId: null, presentingPage: 1, presentingSince: null, sharingSince: null })
    .where(and(eq(videoRooms.id, room.id), eq(videoRooms.status, "abierta")));
  await logSecurityEvent("video_vista_iniciada", { actorId: actor.user.id, ip, detail: `${detail} · partes: ${spec.sections.join(", ")}${spec.noteIds.length ? ` · ${spec.noteIds.length} nota(s)` : ""}` });
  await logRead(actor.user, { matterId: room.matterId, kind: "ficha", detail: `Mostró una vista del expediente al cliente en una cita en video (${spec.sections.join(", ")})` });
  return json({ ok: true, since: since.toISOString(), sections: spec.sections });
}
