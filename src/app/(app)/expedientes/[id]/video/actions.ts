"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, videoRooms } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { str } from "@/lib/actions";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getReminderConfig } from "@/lib/reminders/config";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { endRoom } from "@/lib/video";
import { linkHours } from "@/lib/video-core";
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

/** Crea la sala y el enlace del cliente. El enlace se muestra una sola vez (solo se guarda su hash). */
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
    .values({ matterId, createdById: h.user.id, title, scheduledAt: when, tokenHash: hashRoomToken(token), linkExpiresAt: new Date(Date.now() + hours * 3600_000) })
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
    .set({ tokenHash: hashRoomToken(token), linkExpiresAt: new Date(Date.now() + hours * 3600_000), linkRevokedAt: null, guestPeerId: null, guestSeenAt: null })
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
