"use server";

import { and, eq, inArray, isNull, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, videoRecordings, videoRooms, type VideoRoom } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { str } from "@/lib/actions";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/mfa";
import { can } from "@/lib/permissions";
import { getReminderConfig } from "@/lib/reminders/config";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { endRoom } from "@/lib/video";
import { linkHours, roomDeletable, roomNeverHappened } from "@/lib/video-core";
import { hashRoomToken, newRoomToken } from "@/lib/video-token";

export type VideoLinkState = { error?: string; link?: string; roomId?: number; hours?: number } | undefined;

const DENIED = "No tienes permiso para hacer citas en video en este expediente.";

async function host(matterId: number): Promise<{ user: CurrentUser; matter: NonNullable<Awaited<ReturnType<typeof getAccessibleMatter>>> } | null> {
  const user = await requireUser();
  if (!can(user, "videocitas.usar")) return null;
  const matter = await getAccessibleMatter(user, matterId);
  return matter ? { user, matter } : null;
}

const linkFor = (token: string) => `${getReminderConfig().appUrl.replace(/\/$/, "")}/cita/entrar?t=${token}`;

function parseWhen(value: string): Date | null | undefined {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const d = new Date(value); // zona horaria del despacho (ver instrumentation.ts)
  return Number.isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > 2100 ? undefined : d;
}

/** Crea la sala y el enlace del cliente. En la base de datos queda su hash (para validarlo) y el token cifrado (para que la abogada pueda volver a verlo durante la cita). */
export async function createRoomAction(matterId: number, _prev: VideoLinkState, formData: FormData): Promise<VideoLinkState> {
  const h = await host(matterId);
  if (!h) return { error: DENIED };
  const title = str(formData, "title").trim().slice(0, 120) || "Cita en video";
  const when = parseWhen(str(formData, "scheduledAt"));
  if (when === undefined) return { error: "La fecha y hora de la cita no son válidas." };
  const hours = linkHours(str(formData, "hours"));
  if (hours === null) return { error: "La validez del enlace debe ser de 1 a 168 horas (7 días)." };

  const token = newRoomToken();
  const [room] = await db
    .insert(videoRooms)
    .values({ matterId, createdById: h.user.id, title, scheduledAt: when, tokenHash: hashRoomToken(token), tokenEnc: encryptSecret(token), linkExpiresAt: new Date(Date.now() + hours * 3600_000) })
    .returning({ id: videoRooms.id });
  // Si se programó, queda también en la agenda del expediente (sin el enlace: este solo lo ve quien lo crea).
  if (when) {
    await db.insert(events).values({ matterId, kind: "reunion", title: `${title} (video)`, startsAt: when, assignedId: h.user.id, createdById: h.user.id, notes: `Cita en video. Entrar desde Expedientes › ${h.matter.number} › Cita en video.` });
  }
  const { ip } = await requestMeta();
  await logSecurityEvent("video_sala_creada", { actorId: h.user.id, ip, detail: `Cita #${room.id} · expediente ${h.matter.number} · enlace ${hours} h` });
  revalidatePath(`/expedientes/${matterId}/video`);
  return { link: linkFor(token), roomId: room.id, hours };
}

/** Nuevo enlace para una cita abierta: el anterior deja de funcionar. */
export async function renewLinkAction(roomId: number, _prev: VideoLinkState, formData: FormData): Promise<VideoLinkState> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h) return { error: DENIED };
  if (room.status !== "abierta") return { error: "Esta cita ya terminó." };
  const hours = linkHours(str(formData, "hours"));
  if (hours === null) return { error: "La validez del enlace debe ser de 1 a 168 horas (7 días)." };
  const token = newRoomToken();
  await db
    .update(videoRooms)
    .set({ tokenHash: hashRoomToken(token), tokenEnc: encryptSecret(token), linkExpiresAt: new Date(Date.now() + hours * 3600_000), linkRevokedAt: null, guestPeerId: null, guestSeenAt: null })
    .where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta")));
  const { ip } = await requestMeta();
  await logSecurityEvent("video_enlace_nuevo", { actorId: h.user.id, ip, detail: `Cita #${roomId} · enlace ${hours} h` });
  revalidatePath(`/expedientes/${room.matterId}/video`);
  return { link: linkFor(token), roomId, hours };
}

/** Cancela una cita que no llegó a hacerse (o la cierra si quedó abierta). */
export async function cancelRoomAction(roomId: number): Promise<void> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return;
  await endRoom(room, h.user, room.startedAt ? "finalizada" : "cancelada");
  const { ip } = await requestMeta();
  await logSecurityEvent("video_cita_cancelada", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number}` });
  revalidatePath(`/expedientes/${room.matterId}/video`);
}

export type RoomLinkView = { link?: string; expiresAt?: string; expired?: boolean; missing?: boolean; error?: string };

/** El enlace vigente de una cita abierta, para volver a verlo durante la llamada (por si el cliente lo perdió). Solo quien puede hacer citas en ese expediente. */
export async function viewRoomLinkAction(roomId: number): Promise<RoomLinkView> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h) return { error: DENIED };
  if (room.status !== "abierta") return { error: "Esta cita ya terminó." };
  if (room.linkRevokedAt || room.linkExpiresAt.getTime() <= Date.now()) return { expired: true, expiresAt: room.linkExpiresAt.toISOString() };
  const token = room.tokenEnc ? decryptSecret(room.tokenEnc) : null;
  // Citas creadas antes de esta función: el enlace no se guardó, hay que generar uno nuevo.
  if (!token) return { missing: true };
  const { ip } = await requestMeta();
  await logSecurityEvent("video_enlace_visto", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number}` });
  return { link: linkFor(token), expiresAt: room.linkExpiresAt.toISOString() };
}

async function savedRecordingCounts(roomIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (!roomIds.length) return out;
  const rows = await db.select({ roomId: videoRecordings.roomId }).from(videoRecordings).where(and(inArray(videoRecordings.roomId, roomIds), isNotNull(videoRecordings.documentId)));
  for (const r of rows) out.set(r.roomId, (out.get(r.roomId) ?? 0) + 1);
  return out;
}

/** Quita una cita de la lista (y de la agenda, si se programó y no se hizo). Se conserva toda cita con grabación. */
async function removeRooms(rooms: VideoRoom[]): Promise<void> {
  if (!rooms.length) return;
  // La entrada de la agenda que creó «programar la cita» (mismo título, fecha y autor): si no se hizo, no debe quedar.
  for (const r of rooms) {
    if (!r.scheduledAt || !r.createdById) continue;
    await db.delete(events).where(and(eq(events.matterId, r.matterId), eq(events.kind, "reunion"), eq(events.title, `${r.title} (video)`), eq(events.startsAt, r.scheduledAt), eq(events.createdById, r.createdById), eq(events.status, "pendiente")));
  }
  await db.delete(videoRooms).where(inArray(videoRooms.id, rooms.map((r) => r.id)));
}

/** Elimina una cita de la lista, p. ej. una que no funcionó. No se puede si tiene grabación o si está en uso ahora. */
export async function deleteRoomAction(roomId: number): Promise<void> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h) return;
  const saved = (await savedRecordingCounts([roomId])).get(roomId) ?? 0;
  if (!roomDeletable(room, saved)) return;
  await removeRooms([room]);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_cita_eliminada", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number}` });
  revalidatePath(`/expedientes/${room.matterId}/video`);
}

/** Quita de una vez las citas que no se hicieron: el cliente nunca entró, no hay grabación y ya no están abiertas. */
export async function deleteUnusedRoomsAction(matterId: number): Promise<void> {
  const h = await host(matterId);
  if (!h) return;
  const rooms = await db.select().from(videoRooms).where(and(eq(videoRooms.matterId, matterId), isNull(videoRooms.startedAt)));
  const saved = await savedRecordingCounts(rooms.map((r) => r.id));
  const gone = rooms.filter((r) => roomNeverHappened(r, saved.get(r.id) ?? 0) && roomDeletable(r, 0));
  if (!gone.length) return;
  await removeRooms(gone);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_cita_eliminada", { actorId: h.user.id, ip, detail: `${gone.length} citas sin hacer · expediente ${h.matter.number}` });
  revalidatePath(`/expedientes/${matterId}/video`);
}
