import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { videoRecordings, videoRooms } from "@/db/schema";
import { logSecurityEvent } from "@/lib/security-log";
import { logConsent, stopActiveRecording } from "@/lib/video";
import { canStartRecording, isRecordingExt, maxRecordingBytes } from "@/lib/video-core";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** El abogado empieza a grabar. El servidor lo permite solo si el cliente tiene aceptada la grabación en este momento. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g || g.actor.side !== "host") return "res" in g ? g.res : json({ error: "No permitido" }, 403);
  const { user } = g.actor;
  let room = g.actor.room;
  if (!canStartRecording(room.consentState)) return json({ error: "El cliente no ha aceptado la grabación.", consent: room.consentState }, 409);
  const body = await readJson<{ ext?: unknown; rotate?: unknown }>(req);
  const ext = typeof body?.ext === "string" ? body.ext : "";
  if (!isRecordingExt(ext)) return json({ error: "Formato de grabación no válido." }, 400);
  // «rotate»: la conexión se rehízo y hay que grabar de nuevo desde las nuevas pistas. Se guarda la parte anterior y se
  // empieza otra, sin pedir permiso otra vez (sigue vigente: el cliente no lo ha retirado).
  if (body?.rotate === true && room.activeRecordingId) {
    await stopActiveRecording(room.id, { event: "detenida", side: "host", consent: "keep", userId: user.id });
    room = { ...room, activeRecordingId: null };
  }
  if (room.activeRecordingId) return json({ error: "Ya se está grabando." }, 409);

  const [{ n }] = await db.select({ n: count() }).from(videoRecordings).where(eq(videoRecordings.roomId, room.id));
  const [rec] = await db.insert(videoRecordings).values({ roomId: room.id, matterId: room.matterId, ext, part: n + 1 }).returning({ id: videoRecordings.id });
  // Atómico: solo se activa si el permiso sigue vigente y no hay otra grabación en curso.
  const claimed = await db
    .update(videoRooms)
    .set({ activeRecordingId: rec.id })
    .where(and(eq(videoRooms.id, room.id), eq(videoRooms.consentState, "aceptado"), isNull(videoRooms.activeRecordingId)))
    .returning({ id: videoRooms.id });
  if (!claimed[0]) {
    await db.delete(videoRecordings).where(eq(videoRecordings.id, rec.id));
    return json({ error: "El permiso ya no está vigente.", consent: "ninguno" }, 409);
  }
  const logId = await logConsent(room, "iniciada", "host", rec.id);
  await db.update(videoRecordings).set({ consentLogId: logId }).where(eq(videoRecordings.id, rec.id));
  await logSecurityEvent("video_grabacion_iniciada", { actorId: user.id, detail: `Cita #${room.id} · expediente #${room.matterId} · grabación #${rec.id}` });
  return json({ id: rec.id, maxBytes: maxRecordingBytes() });
}
