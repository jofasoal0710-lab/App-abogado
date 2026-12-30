import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, gte, inArray, isNull, like, lt, or, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { documents, matterNotes, matters, securityEvents, signatureRequests, videoComments, videoConsentLog, videoRecordingParts, videoRecordings, videoRooms, videoSignals, type VideoRoom } from "@/db/schema";
import { getWritableMatter } from "./matter-write";
import { getCurrentUser, type CurrentUser } from "./auth";
import { can } from "./permissions";
import { logSecurityEvent, requestMeta } from "./security-log";
import { deleteFile, readStoredFile, saveServerFile } from "./storage";
import {
  CHUNK_MAX_BYTES,
  CONSENT_VERSION,
  GUEST_STALE_MS,
  ROOM_MAX_HOURS,
  VIDEO_COOKIE,
  containerMime,
  formatDuration,
  guestMayEnter,
  guestSlotFree,
  isRecordingExt,
  looksLikeRoomToken,
  recordingDocName,
  type Side,
} from "./video-core";
import { clearPresenting, presentingOf } from "./video-present";
import { PRESENT_HOST_FRESH_MS, presentedLines, type Presenting } from "./video-present-core";
import { commentLines } from "./video-comments-core";
import { SHARE_HOST_FRESH_MS } from "./video-screen-core";
import { signStatus } from "./signature-core";
import { clearLive } from "./video-live";
import { hashRoomToken } from "./video-token";

export type Actor = { side: "host"; user: CurrentUser; room: VideoRoom } | { side: "guest"; room: VideoRoom };

export async function roomForToken(token: string): Promise<VideoRoom | null> {
  if (!looksLikeRoomToken(token)) return null;
  const [r] = await db.select().from(videoRooms).where(eq(videoRooms.tokenHash, hashRoomToken(token))).limit(1);
  return r ?? null;
}

/**
 * Quién hace la petición respecto a esta sala:
 *  - «host»: una persona del despacho con sesión, con permiso para citas en video y acceso al expediente;
 *  - «guest»: quien trae la cookie de este enlace (el cliente).
 * Cualquier otra cosa, null (que las rutas responden como «no encontrado»).
 */
export async function actorForRoom(roomId: number): Promise<Actor | null> {
  if (!Number.isInteger(roomId)) return null;
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  if (!room) return null;
  const user = await getCurrentUser();
  if (user && can(user, "videocitas.usar") && (await getWritableMatter(user, room.matterId))) return { side: "host", user, room };
  const token = (await cookies()).get(VIDEO_COOKIE)?.value ?? "";
  if (looksLikeRoomToken(token) && hashRoomToken(token) === room.tokenHash) return { side: "guest", room };
  return null;
}

/** El cliente solo puede actuar si su enlace sigue vigente y es quien ocupa su lugar en la sala. */
export function guestMayAct(room: VideoRoom, peer: string | null, now = new Date()): boolean {
  return guestMayEnter(room, now) && !!peer && room.guestPeerId === peer;
}

/** La abogada sigue en la sala (su navegador consultó hace poco). */
/** Deja de presentar la pantalla del expediente. */
export async function clearSharing(roomId: number): Promise<boolean> {
  const r = await db.update(videoRooms).set({ sharingSince: null }).where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta"))).returning({ id: videoRooms.id });
  return r.length > 0;
}

export function hostIsFresh(room: VideoRoom, now = new Date(), maxMs = GUEST_STALE_MS): boolean {
  return !!room.hostSeenAt && now.getTime() - room.hostSeenAt.getTime() <= maxMs;
}

export const roomIsOpen = (room: VideoRoom) => room.status === "abierta";

/** El cliente ocupa (o recupera) su lugar. Atómico: dos navegadores con el mismo enlace no pueden entrar a la vez. */
export async function joinAsGuest(room: VideoRoom, name: string, peer: string | null): Promise<{ ok: true; peer: string } | { ok: false }> {
  const fresh = randomBytes(16).toString("hex");
  const staleBefore = new Date(Date.now() - GUEST_STALE_MS);
  const rows = await db
    .update(videoRooms)
    .set({
      guestName: name,
      guestPeerId: peer && room.guestPeerId === peer ? peer : fresh,
      guestSeenAt: new Date(),
      startedAt: room.startedAt ?? new Date(),
    })
    .where(
      and(
        eq(videoRooms.id, room.id),
        eq(videoRooms.status, "abierta"),
        or(isNull(videoRooms.guestSeenAt), lt(videoRooms.guestSeenAt, staleBefore), peer ? eq(videoRooms.guestPeerId, peer) : sql`false`),
      ),
    )
    .returning({ peer: videoRooms.guestPeerId });
  if (!rows[0]) return { ok: false };
  // Si es otra persona (no quien ya estaba), se empieza la conexión desde cero.
  if (rows[0].peer !== peer) await db.delete(videoSignals).where(eq(videoSignals.roomId, room.id));
  return { ok: true, peer: rows[0].peer! };
}

export async function touchSeen(actor: Actor): Promise<void> {
  if (actor.side === "host") await db.update(videoRooms).set({ hostSeenAt: new Date() }).where(eq(videoRooms.id, actor.room.id));
  else await db.update(videoRooms).set({ guestSeenAt: new Date() }).where(eq(videoRooms.id, actor.room.id));
}

export type ConsentEvent = "solicitada" | "aceptada" | "rechazada" | "revocada" | "iniciada" | "detenida" | "finalizada";

export async function logConsent(room: VideoRoom, event: ConsentEvent, side: Side, recordingId: number | null = null): Promise<number> {
  const { ip, userAgent } = await requestMeta();
  const [row] = await db
    .insert(videoConsentLog)
    .values({ roomId: room.id, event, side, textVersion: CONSENT_VERSION, guestName: room.guestName, recordingId, ip: ip.slice(0, 64), userAgent: userAgent?.slice(0, 300) ?? null })
    .returning({ id: videoConsentLog.id });
  return row.id;
}

/**
 * Corta la grabación en curso (si la hay) y la guarda: el permiso se agota. Lo llaman el abogado al detenerla, el
 * cliente al revocarla, la salida de cualquiera de los dos y la limpieza de grabaciones abandonadas.
 */
export async function stopActiveRecording(roomId: number, how: { event: ConsentEvent; side: Side; consent: "ninguno" | "revocado" | "keep"; userId: number | null }): Promise<{ documentId: number | null } | null> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  if (!room) return null;
  const recId = room.activeRecordingId;
  // Primero se retira el permiso y la grabación activa, en un solo UPDATE: a partir de aquí el servidor rechaza más trozos.
  const set: Partial<typeof videoRooms.$inferInsert> = { activeRecordingId: null };
  if (how.consent !== "keep" && room.consentState === "aceptado") set.consentState = how.consent;
  await db.update(videoRooms).set(set).where(eq(videoRooms.id, roomId));
  if (room.consentState === "aceptado" || recId) await logConsent(room, how.event, how.side, recId);
  if (!recId) return { documentId: null };
  const doc = await finalizeRecording(recId, how.userId);
  return { documentId: doc };
}

/**
 * Junta los trozos en un solo archivo y lo registra como documento del expediente. Idempotente: si dos
 * llamadas coinciden, solo una cierra la grabación.
 */
export async function finalizeRecording(recordingId: number, userId: number | null, forceStatus?: "incompleta"): Promise<number | null> {
  const claimed = await db
    .update(videoRecordings)
    .set({ status: "cerrando" })
    .where(and(eq(videoRecordings.id, recordingId), eq(videoRecordings.status, "grabando")))
    .returning();
  const rec = claimed[0];
  if (!rec) return null;

  const parts = await db.select().from(videoRecordingParts).where(eq(videoRecordingParts.recordingId, recordingId)).orderBy(asc(videoRecordingParts.seq));
  const buffers: Buffer[] = [];
  let complete = !forceStatus;
  for (const p of parts) {
    const b = await readStoredFile(p.storageKey, CHUNK_MAX_BYTES + 1024);
    if (!b) {
      complete = false;
      break; // un hueco: no se sigue (los trozos posteriores no se podrían reproducir)
    }
    buffers.push(b);
  }
  const finish = async (status: "completa" | "incompleta", documentId: number | null) => {
    await db.update(videoRecordings).set({ status, documentId, endedAt: new Date() }).where(eq(videoRecordings.id, recordingId));
    for (const p of parts) await deleteFile(p.storageKey).catch(() => {});
    await db.delete(videoRecordingParts).where(eq(videoRecordingParts.recordingId, recordingId));
  };
  if (buffers.length === 0) {
    await finish("incompleta", null);
    return null;
  }
  const data = Buffer.concat(buffers);
  const ext = isRecordingExt(rec.ext) ? rec.ext : "webm";
  const [matter] = await db.select({ number: matters.number }).from(matters).where(eq(matters.id, rec.matterId)).limit(1);
  const name = recordingDocName(matter?.number ?? `EXP-${rec.matterId}`, rec.startedAt, rec.part, ext);
  const mime = containerMime(ext);
  const key = await saveServerFile(data, name, mime);
  const [doc] = await db
    .insert(documents)
    .values({ matterId: rec.matterId, name, category: "Cita en video", mimeType: mime, sizeBytes: data.length, storageKey: key, uploadedById: userId })
    .returning({ id: documents.id });
  await finish(complete ? "completa" : "incompleta", doc.id);
  await logSecurityEvent("video_grabacion_guardada", { actorId: userId ?? undefined, detail: `Expediente #${rec.matterId} · ${name} · ${data.length} bytes${complete ? "" : " (incompleta)"}` });
  return doc.id;
}

/** Cierra la cita: corta la grabación, borra las señales y deja una nota en el expediente. */
export async function endRoom(room: VideoRoom, user: CurrentUser, status: "finalizada" | "cancelada" = "finalizada"): Promise<void> {
  const stopped = await stopActiveRecording(room.id, { event: "finalizada", side: "host", consent: "ninguno", userId: user.id });
  const endedAt = new Date();
  const claimed = await db
    .update(videoRooms)
    .set({ status, endedAt, tokenEnc: null, consentState: "ninguno", activeRecordingId: null, presentingDocumentId: null, presentingPage: 1, presentingSince: null, sharingSince: null, liveView: null, liveSince: null, signTokenEnc: null, guestPeerId: null, guestSeenAt: null })
    .where(and(eq(videoRooms.id, room.id), eq(videoRooms.status, "abierta")))
    .returning();
  if (!claimed[0]) return;
  await db.delete(videoSignals).where(eq(videoSignals.roomId, room.id));
  if (status === "cancelada" || !room.startedAt) return;

  const recs = await db.select({ part: videoRecordings.part, documentId: videoRecordings.documentId }).from(videoRecordings).where(eq(videoRecordings.roomId, room.id));
  const saved = recs.filter((r) => r.documentId).length;
  const secs = (endedAt.getTime() - room.startedAt.getTime()) / 1000;
  const shownEvents = await db
    .select({ at: securityEvents.at, kind: securityEvents.kind, detail: securityEvents.detail })
    .from(securityEvents)
    .where(and(inArray(securityEvents.kind, ["video_presentacion_iniciada", "video_pantalla_iniciada", "video_vista_iniciada"]), like(securityEvents.detail, `Cita #${room.id} ·%`), gte(securityEvents.at, room.startedAt)))
    .orderBy(asc(securityEvents.at));
  const shown = presentedLines(shownEvents, (d) => d.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " "));
  const said = await db.select().from(videoComments).where(eq(videoComments.roomId, room.id)).orderBy(asc(videoComments.id));
  const saidLines = commentLines(said, (d) => d.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " "));
  const body =
    `Cita en video con ${room.guestName ?? "el cliente"}: duró ${formatDuration(secs)}. ` +
    (saved > 0
      ? `Se grabó con el consentimiento del cliente (${saved} ${saved === 1 ? "grabación guardada" : "grabaciones guardadas"} en Documentos${stopped?.documentId ? "" : ""}).`
      : "No se grabó.") +
    (saidLines.length ? `\n\nComentarios del cliente durante la cita:\n${saidLines.map((l) => `- ${l}`).join("\n")}` : "") +
    (shown.length ? `\n\nSe le presentó al cliente:\n${shown.map((l) => `- ${l}`).join("\n")}` : "") +
    (claimed[0].notes?.trim() ? `\n\nNotas de la cita:\n${claimed[0].notes.trim()}` : "");
  await db.insert(matterNotes).values({ matterId: room.matterId, authorId: user.id, body });
}

/**
 * Limpieza de grabaciones abandonadas: si el navegador del abogado se cerró sin terminar, lo ya subido se guarda
 * como grabación incompleta y se retira el permiso. Se llama desde el mantenimiento y al abrir la lista de citas.
 */
export async function closeStaleRecordings(): Promise<number> {
  const staleBefore = new Date(Date.now() - 2 * 60_000);
  const stale = await db
    .select({ roomId: videoRooms.id })
    .from(videoRooms)
    .where(and(sql`${videoRooms.activeRecordingId} is not null`, or(isNull(videoRooms.hostSeenAt), lt(videoRooms.hostSeenAt, staleBefore))));
  for (const s of stale) await stopActiveRecording(s.roomId, { event: "detenida", side: "host", consent: "ninguno", userId: null });
  // Las citas abiertas hace más de ROOM_MAX_HOURS se cierran solas.
  await db
    .update(videoRooms)
    .set({ status: "finalizada", endedAt: new Date() })
    .where(and(eq(videoRooms.status, "abierta"), lt(videoRooms.createdAt, new Date(Date.now() - ROOM_MAX_HOURS * 3600_000)), isNull(videoRooms.activeRecordingId)));
  // Las señales de citas terminadas no sirven de nada.
  await db.execute(sql`delete from video_signals where room_id in (select id from video_rooms where status <> 'abierta')`);
  return stale.length;
}

/** Lo que el navegador necesita saber de la sala en cada consulta. */
export async function roomView(actor: Actor) {
  const now = new Date();
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, actor.room.id)).limit(1);
  if (!room) return null;
  // Si el cliente se fue (o perdió la conexión) mientras se grababa, la grabación se corta: el permiso no sobrevive a su presencia.
  if (room.activeRecordingId && guestSlotFree(room.guestSeenAt, now)) {
    await stopActiveRecording(room.id, { event: "detenida", side: "guest", consent: "ninguno", userId: null });
    return roomView(actor);
  }
  let rec: { id: number; startedAt: Date; part: number } | null = null;
  if (room.activeRecordingId) {
    const [r] = await db.select({ id: videoRecordings.id, startedAt: videoRecordings.startedAt, part: videoRecordings.part }).from(videoRecordings).where(eq(videoRecordings.id, room.activeRecordingId)).limit(1);
    rec = r ?? null;
  }
  // Presentación: solo mientras la abogada siga en la sala. Si se fue (cerró o cambió de pantalla), se deja de presentar.
  let presenting: Presenting | null = null;
  if (room.presentingDocumentId) {
    if (!hostIsFresh(room, now, PRESENT_HOST_FRESH_MS)) await clearPresenting(room.id);
    else presenting = await presentingOf(room);
  }
  // Pantalla del expediente: igual, solo mientras la abogada siga en la sala.
  let sharing = false;
  if (room.sharingSince) {
    if (!hostIsFresh(room, now, SHARE_HOST_FRESH_MS)) await clearSharing(room.id);
    else sharing = true;
  }
  // Vista del expediente en vivo: igual, solo mientras la abogada siga en la sala.
  let live: { sections: string[]; since: string } | null = null;
  if (room.liveView && room.liveSince) {
    if (!hostIsFresh(room, now, PRESENT_HOST_FRESH_MS)) await clearLive(room.id);
    else live = { sections: room.liveView.sections, since: room.liveSince.toISOString() };
  }
  // Firma pedida durante la cita: pendiente o ya firmada (si se revocó o caducó, es como si no hubiera).
  let sign: { title: string; status: "pendiente" | "firmada"; signer: string | null } | null = null;
  if (room.signRequestId) {
    const [sr] = await db.select().from(signatureRequests).where(eq(signatureRequests.id, room.signRequestId)).limit(1);
    const st = sr ? signStatus(sr, now) : null;
    if (sr && (st === "pendiente" || st === "firmada")) sign = { title: sr.title, status: st, signer: st === "firmada" ? sr.signerName : null };
  }
  // Los comentarios del cliente los ve solo la abogada.
  const comments =
    actor.side === "host"
      ? (await db.select().from(videoComments).where(eq(videoComments.roomId, room.id)).orderBy(desc(videoComments.id)).limit(30)).reverse().map((c) => ({ id: c.id, at: c.at.toISOString(), doc: c.docName, page: c.page, text: c.body }))
      : undefined;
  return {
    status: room.status,
    comments,
    sign,
    presenting,
    sharing,
    live,
    consent: room.consentState,
    recording: rec ? { id: rec.id, since: rec.startedAt.toISOString(), part: rec.part } : null,
    guestName: room.guestName,
    guestPresent: !guestSlotFree(room.guestSeenAt, now),
    hostPresent: hostIsFresh(room, now),
    startedAt: room.startedAt?.toISOString() ?? null,
    linkActive: guestMayEnter(room, now),
    muteGuestAt: room.muteGuestAt?.toISOString() ?? null,
    now: now.toISOString(),
  };
}

export async function signalsFor(roomId: number, side: Side, after: number) {
  const other: Side = side === "host" ? "guest" : "host";
  return db
    .select({ id: videoSignals.id, kind: videoSignals.kind, payload: videoSignals.payload })
    .from(videoSignals)
    .where(and(eq(videoSignals.roomId, roomId), eq(videoSignals.side, other), gt(videoSignals.id, after)))
    .orderBy(asc(videoSignals.id))
    .limit(60);
}
