"use server";

import { pickHourlyRate } from "@/lib/rates";
import { clientRateOf } from "@/lib/rates-db";
import { and, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { clients, documents, events, matters, signatureRequests, timeEntries, videoRecordings, videoRooms, type VideoRoom } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { str } from "@/lib/actions";
import { config } from "@/lib/config";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/mfa";
import { can } from "@/lib/permissions";
import { getReminderConfig, isSmtpConfigured } from "@/lib/reminders/config";
import { escapeHtml } from "@/lib/reminders/logic";
import { describeMailError, sendMail } from "@/lib/reminders/mailer";
import { loadRoomReport, roomReportPdf } from "@/lib/video-report";
import { roomReportFilename } from "@/lib/video-report-core";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { endRoom } from "@/lib/video";
import { callMinutes, callWindow, formatWhen, inviteText, reminderText, summaryText, waLink, type InviteInput } from "@/lib/video-sched";
import { todayISO } from "@/lib/dates";
import { linkHours, roomDeletable, roomNeverHappened } from "@/lib/video-core";
import { viewKind } from "@/lib/doc-viewer";
import { documentHash } from "@/lib/signature";
import { cleanSignTitle } from "@/lib/signature-core";
import { newSharePassword } from "@/lib/video-share";
import { MAX_FOLLOWUP, cleanTaskLine, followupDueDefault, followupLines, nextCallDefault, nextCallTitle, validDueDate } from "@/lib/video-followup-core";
import { hashRoomToken, newRoomToken } from "@/lib/video-token";
import { customVideoMessage } from "@/lib/video-message";

export type VideoLinkState = {
  error?: string;
  link?: string;
  roomId?: number;
  hours?: number;
  /** Mensaje de invitación listo para enviar, y el enlace de WhatsApp que lo abre (con el teléfono del cliente si se conoce). */
  message?: string;
  waHref?: string;
  /** Texto de «cuándo» para mostrar (solo si la cita está programada). */
  when?: string;
  hasPhone?: boolean;
} | undefined;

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

/** Cliente del expediente: nombre para saludar (solo personas físicas: el primer nombre) y teléfono para el WhatsApp. */
async function guestOf(matterId: number): Promise<{ greet: string | null; phone: string | null; name: string | null; email: string | null }> {
  const [row] = await db.select({ name: clients.name, type: clients.type, phone: clients.phone, email: clients.email }).from(matters).innerJoin(clients, eq(clients.id, matters.clientId)).where(eq(matters.id, matterId)).limit(1);
  if (!row) return { greet: null, phone: null, name: null, email: null };
  const first = row.type === "persona" ? row.name.trim().split(/\s+/)[0] : "";
  return { greet: first || null, phone: row.phone, name: row.name, email: row.email?.trim() || null };
}

/** Todo lo que la abogada necesita para invitar: el texto, el WhatsApp y el enlace. */
async function inviteFor(room: Pick<VideoRoom, "matterId" | "scheduledAt" | "durationMinutes">, hostName: string, token: string, kind: "invitacion" | "dia" | "hora" = "invitacion") {
  const g = await guestOf(room.matterId);
  const link = linkFor(token);
  const o: InviteInput = { guest: g.greet, lawyer: hostName, firm: config.firmName, startsAt: room.scheduledAt, minutes: room.durationMinutes, link };
  const message = (await customVideoMessage(kind, o)) ?? (kind === "invitacion" ? inviteText(o) : reminderText(kind, o));
  return { link, message, waHref: waLink(message, g.phone), hasPhone: !!g.phone };
}

const publicWhen = (d: Date | null) => (d ? formatWhen(d) : undefined);

/** Crea la sala y el enlace del cliente. En la base de datos queda su hash (para validarlo) y el token cifrado (para que la abogada pueda volver a verlo durante la cita). */
export async function createRoomAction(matterId: number, _prev: VideoLinkState, formData: FormData): Promise<VideoLinkState> {
  return createRoomCore(matterId, formData, true);
}

/** `refresh` es false cuando se llama desde la tarjeta de cierre: refrescar la página haría desaparecer esa tarjeta. */
async function createRoomCore(matterId: number, formData: FormData, refresh: boolean): Promise<VideoLinkState> {
  const h = await host(matterId);
  if (!h) return { error: DENIED };
  const title = str(formData, "title").trim().slice(0, 120) || "Cita en video";
  const when = parseWhen(str(formData, "scheduledAt"));
  if (when === undefined) return { error: "La fecha y hora de la cita no son válidas." };
  if (when && when.getTime() < Date.now() - 5 * 60_000) return { error: "La fecha y hora de la cita ya pasaron. Elija una futura o deje el campo vacío para una cita inmediata." };
  const minutes = callMinutes(str(formData, "minutes"));
  if (minutes === null) return { error: "La duración debe ser de 5 a 240 minutos." };
  const hours = linkHours(str(formData, "hours"));
  if (hours === null) return { error: "La validez del enlace debe ser de 1 a 168 horas (7 días)." };

  // Cita programada: el enlace abre 15 min antes y caduca poco después de que termine. Inmediata: vale «hours» horas desde ahora.
  const win = when ? callWindow(when, minutes) : null;
  const token = newRoomToken();
  const [room] = await db
    .insert(videoRooms)
    .values({
      matterId,
      createdById: h.user.id,
      title,
      scheduledAt: when,
      durationMinutes: minutes,
      linkOpensAt: win?.opensAt ?? null,
      tokenHash: hashRoomToken(token),
      tokenEnc: encryptSecret(token),
      linkExpiresAt: win ? win.expiresAt : new Date(Date.now() + hours * 3600_000),
    })
    .returning();
  // Si se programó, queda en la agenda del expediente con el enlace PARA LA ABOGADA (el del cliente no se guarda en la agenda).
  if (when) {
    const [ev] = await db
      .insert(events)
      .values({
        matterId,
        kind: "reunion",
        title: `${title} (video)`,
        startsAt: when,
        endsAt: new Date(when.getTime() + minutes * 60_000),
        meetingUrl: `${getReminderConfig().appUrl.replace(/\/$/, "")}/video/${room.id}`,
        assignedId: h.user.id,
        createdById: h.user.id,
        notes: `Cita en video de ${minutes} min. Entre a la sala con el enlace de este evento.`,
      })
      .returning({ id: events.id });
    await db.update(videoRooms).set({ eventId: ev.id }).where(eq(videoRooms.id, room.id));
  }
  const inv = await inviteFor(room, h.user.name, token);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_sala_creada", { actorId: h.user.id, ip, detail: `Cita #${room.id} · expediente ${h.matter.number} · ${when ? `programada, ${minutes} min` : `inmediata, enlace ${hours} h`}` });
  if (refresh) revalidatePath(`/expedientes/${matterId}/video`);
  return { ...inv, roomId: room.id, hours, when: publicWhen(when) };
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
  // Programada y todavía por venir: el enlace nuevo conserva la ventana de la cita. Si no, vale «hours» horas desde ahora.
  const win = room.scheduledAt ? callWindow(room.scheduledAt, room.durationMinutes) : null;
  const keep = !!win && win.expiresAt.getTime() > Date.now() + 3600_000;
  await db
    .update(videoRooms)
    .set({
      tokenHash: hashRoomToken(token),
      tokenEnc: encryptSecret(token),
      linkExpiresAt: keep ? win!.expiresAt : new Date(Date.now() + hours * 3600_000),
      linkOpensAt: keep ? win!.opensAt : null,
      linkRevokedAt: null,
      guestPeerId: null,
      guestSeenAt: null,
    })
    .where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta")));
  const inv = await inviteFor(room, h.user.name, token);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_enlace_nuevo", { actorId: h.user.id, ip, detail: `Cita #${roomId} · enlace ${keep ? "con la ventana de la cita" : `${hours} h`}` });
  revalidatePath(`/expedientes/${room.matterId}/video`);
  return { ...inv, roomId, hours, when: publicWhen(room.scheduledAt) };
}

/** Mueve una cita programada a otra hora: el enlace del cliente sigue siendo el mismo, y la agenda se actualiza. */
export async function rescheduleRoomAction(roomId: number, _prev: VideoLinkState, formData: FormData): Promise<VideoLinkState> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h) return { error: DENIED };
  if (room.status !== "abierta") return { error: "Esta cita ya terminó." };
  if (room.startedAt) return { error: "Esta cita ya empezó." };
  const when = parseWhen(str(formData, "scheduledAt"));
  if (!when) return { error: "Indique la nueva fecha y hora." };
  if (when.getTime() < Date.now() - 5 * 60_000) return { error: "La nueva hora ya pasó." };
  const minutes = callMinutes(str(formData, "minutes") || String(room.durationMinutes));
  if (minutes === null) return { error: "La duración debe ser de 5 a 240 minutos." };
  const win = callWindow(when, minutes);
  await db
    .update(videoRooms)
    .set({ scheduledAt: when, durationMinutes: minutes, linkOpensAt: win.opensAt, linkExpiresAt: win.expiresAt, linkRevokedAt: null, guestConfirmation: "pendiente", guestConfirmedAt: null, guestNote: null, reminderDayAt: null, reminderHourAt: null })
    .where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta")));
  if (room.eventId) await db.update(events).set({ startsAt: when, endsAt: new Date(when.getTime() + minutes * 60_000) }).where(and(eq(events.id, room.eventId), eq(events.status, "pendiente")));
  else {
    const [ev] = await db.insert(events).values({ matterId: room.matterId, kind: "reunion", title: `${room.title} (video)`, startsAt: when, endsAt: new Date(when.getTime() + minutes * 60_000), meetingUrl: `${getReminderConfig().appUrl.replace(/\/$/, "")}/video/${room.id}`, assignedId: h.user.id, createdById: h.user.id }).returning({ id: events.id });
    await db.update(videoRooms).set({ eventId: ev.id }).where(eq(videoRooms.id, roomId));
  }
  const token = room.tokenEnc ? decryptSecret(room.tokenEnc) : null;
  const { ip } = await requestMeta();
  await logSecurityEvent("video_cita_reprogramada", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number}` });
  revalidatePath(`/expedientes/${room.matterId}/video`);
  if (!token) return { roomId, when: formatWhen(when) };
  const inv = await inviteFor({ ...room, scheduledAt: when, durationMinutes: minutes }, h.user.name, token);
  const message = `Hola, le escribe ${h.user.name}. Cambiamos la hora de nuestra cita en video.\n${inv.message.split("\n").slice(1).join("\n")}`;
  const g = await guestOf(room.matterId);
  return { ...inv, message, waHref: waLink(message, g.phone), roomId, when: formatWhen(when) };
}

/** Texto del recordatorio para el cliente (día antes o una hora antes). Queda anotado que ya se preparó. */
export async function reminderMessageAction(roomId: number, kind: "dia" | "hora"): Promise<{ message?: string; waHref?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h) return { error: DENIED };
  if (room.status !== "abierta" || !room.scheduledAt) return { error: "Esta cita no está programada." };
  const token = room.tokenEnc ? decryptSecret(room.tokenEnc) : null;
  if (!token) return { error: "Genere un enlace nuevo para esta cita antes de enviar el recordatorio." };
  const inv = await inviteFor(room, h.user.name, token, kind);
  await db.update(videoRooms).set(kind === "dia" ? { reminderDayAt: new Date() } : { reminderHourAt: new Date() }).where(eq(videoRooms.id, roomId));
  revalidatePath(`/expedientes/${room.matterId}/video`);
  return { message: inv.message, waHref: inv.waHref };
}

/** Cancela una cita que no llegó a hacerse (o la cierra si quedó abierta). */
export async function cancelRoomAction(roomId: number): Promise<void> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return;
  await endRoom(room, h.user, room.startedAt ? "finalizada" : "cancelada");
  if (!room.startedAt && room.eventId) await db.delete(events).where(and(eq(events.id, room.eventId), eq(events.status, "pendiente")));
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
  for (const r of rooms) {
    // Evento de la agenda creado al programar la cita. Las citas anteriores a esto se reconocen por título, fecha y autor.
    if (r.eventId) await db.delete(events).where(and(eq(events.id, r.eventId), eq(events.status, "pendiente")));
    else if (r.scheduledAt && r.createdById) await db.delete(events).where(and(eq(events.matterId, r.matterId), eq(events.kind, "reunion"), eq(events.title, `${r.title} (video)`), eq(events.startsAt, r.scheduledAt), eq(events.createdById, r.createdById), eq(events.status, "pendiente")));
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


const NOTES_MAX = 8000;

/** Notas de la abogada durante la cita (se guardan solas mientras escribe). Al terminar la cita pasan a una nota del expediente. */
export async function saveRoomNotesAction(roomId: number, text: string): Promise<{ ok: boolean }> {
  const [room] = await db.select({ id: videoRooms.id, matterId: videoRooms.matterId, status: videoRooms.status }).from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return { ok: false };
  await db.update(videoRooms).set({ notes: String(text ?? "").slice(0, NOTES_MAX) || null }).where(eq(videoRooms.id, roomId));
  return { ok: true };
}

/** La abogada pide silenciar el micrófono del cliente: su navegador lo apaga una vez y él puede volver a activarlo. */
export async function muteGuestAction(roomId: number): Promise<{ ok: boolean }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return { ok: false };
  await db.update(videoRooms).set({ muteGuestAt: new Date() }).where(eq(videoRooms.id, roomId));
  return { ok: true };
}

export type EndSummary = {
  minutes: number;
  matterId: number;
  matterNumber: string;
  summary: string;
  waHref: string;
  hasPhone: boolean;
  logged: boolean;
  description: string;
  /** Correo del cliente (null si no tiene) y si el servidor puede enviar correos. */
  clientEmail: string | null;
  mailReady: boolean;
  /** Cuándo se le mandó el resumen por correo (ISO) o null. */
  sentAt: string | null;
  /** Líneas de las notas que pueden volverse tareas, cuántas tareas ya nacieron de esta cita, y lo sugerido para la siguiente cita. */
  taskLines: string[];
  taskDue: string;
  tasksCreated: number;
  nextWhen: string;
  nextMinutes: number;
  nextTitle: string;
};

/** Lo que se ofrece al terminar la cita: registrar las horas y un resumen para el cliente a partir de las notas. */
export async function endSummaryAction(roomId: number): Promise<EndSummary | null> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "finalizada" || !room.startedAt || !room.endedAt) return null;
  const minutes = Math.max(1, Math.round((room.endedAt.getTime() - room.startedAt.getTime()) / 60_000));
  const g = await guestOf(room.matterId);
  const summary = summaryText({ guest: g.greet, lawyer: h.user.name, firm: config.firmName, when: room.startedAt, notes: room.notes ?? "" });
  return { minutes, matterId: room.matterId, matterNumber: h.matter.number, summary, waHref: waLink(summary, g.phone), hasPhone: !!g.phone, logged: !!room.timeEntryId, description: `Cita en video con ${room.guestName ?? g.name ?? "el cliente"}`, clientEmail: g.email, mailReady: isSmtpConfigured(getReminderConfig()), sentAt: room.summarySentAt?.toISOString() ?? null,
    taskLines: followupLines(room.notes), taskDue: followupDueDefault(room.endedAt), tasksCreated: await tasksFromRoom(room.matterId, roomId).then((r) => r.length),
    nextWhen: nextCallDefault(room.startedAt), nextMinutes: room.durationMinutes, nextTitle: nextCallTitle(room.title),
  };
}

const taskMarker = (roomId: number) => `Nació de la cita en video #${roomId}.`;

/** Tareas del expediente que ya nacieron de esta cita (para no repetirlas). */
async function tasksFromRoom(matterId: number, roomId: number): Promise<string[]> {
  const rows = await db.select({ title: events.title }).from(events).where(and(eq(events.matterId, matterId), eq(events.kind, "tarea"), eq(events.notes, taskMarker(roomId))));
  return rows.map((r) => r.title);
}

/** Convierte líneas de las notas de la cita en tareas del expediente, a nombre de quien hizo la cita y con la fecha límite elegida. Las que ya existen no se repiten. */
export async function createFollowupTasksAction(roomId: number, lines: string[], due: string): Promise<{ ok?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "finalizada") return { error: DENIED };
  if (!validDueDate(String(due ?? ""), new Date())) return { error: "Indique una fecha límite válida: desde hoy y hasta dentro de un año." };
  if (!Array.isArray(lines) || lines.length > MAX_FOLLOWUP) return { error: `Elija hasta ${MAX_FOLLOWUP} tareas.` };
  const clean: string[] = [];
  for (const raw of lines) {
    const t = cleanTaskLine(String(raw));
    if (t && !clean.some((c) => c.toLowerCase() === t.toLowerCase())) clean.push(t);
  }
  if (!clean.length) return { error: "Marque al menos una tarea (de 3 a 250 caracteres)." };
  const existing = (await tasksFromRoom(room.matterId, roomId)).map((t) => t.toLowerCase());
  const fresh = clean.filter((t) => !existing.includes(t.toLowerCase()));
  if (!fresh.length) return { error: "Esas tareas ya se crearon desde esta cita." };
  await db.insert(events).values(fresh.map((title) => ({ kind: "tarea" as const, title, matterId: room.matterId, assignedId: h.user.id, createdById: h.user.id, priority: "normal" as const, startsAt: new Date(`${due}T17:00`), notes: taskMarker(roomId) })));
  const { ip } = await requestMeta();
  await logSecurityEvent("video_tareas_creadas", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number} · ${fresh.length} tarea(s)` });
  const skipped = clean.length - fresh.length;
  return { ok: `${fresh.length === 1 ? "Se creó 1 tarea" : `Se crearon ${fresh.length} tareas`} en ${h.matter.number}, con vencimiento el ${due.split("-").reverse().join("/")}.${skipped ? ` (${skipped} ya existía${skipped === 1 ? "" : "n"}.)` : ""}` };
}

/** Agenda la siguiente cita del mismo expediente desde la tarjeta de cierre: la misma sala programada de siempre, con la invitación lista. */
export async function scheduleNextCallAction(roomId: number, when: string, minutes: number): Promise<VideoLinkState> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "finalizada") return { error: DENIED };
  if (!when) return { error: "Elija la fecha y la hora de la próxima cita." };
  const fd = new FormData();
  fd.set("title", nextCallTitle(room.title));
  fd.set("scheduledAt", String(when));
  fd.set("minutes", String(minutes));
  fd.set("hours", "24");
  const r = await createRoomCore(room.matterId, fd, false);
  if (r && !r.error) {
    const { ip } = await requestMeta();
    await logSecurityEvent("video_proxima_cita", { actorId: h.user.id, ip, detail: `Cita #${roomId} → #${r.roomId} · expediente ${h.matter.number}` });
  }
  return r;
}

/** Registra los minutos de la cita como horas del expediente (una sola vez por cita). */
export async function logRoomHoursAction(roomId: number, minutes: number, description: string, billable: boolean): Promise<{ ok?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "finalizada") return { error: DENIED };
  if (room.timeEntryId) return { error: "Las horas de esta cita ya se registraron." };
  const mins = Math.round(Number(minutes));
  if (!Number.isInteger(mins) || mins < 1 || mins > 24 * 60) return { error: "La duración debe ser de 1 minuto a 24 horas." };
  const desc = String(description ?? "").trim().slice(0, 1000);
  if (desc.length < 3) return { error: "Describa el trabajo realizado." };
  // Misma tarifa que al registrar horas a mano: la del expediente si cobra por horas con tarifa propia; si no, la de la abogada.
  const rate = pickHourlyRate({ matterBillingType: h.matter.billingType, matterRateCents: h.matter.hourlyRateCents, clientRateCents: await clientRateOf(h.matter.clientId), userRateCents: h.user.hourlyRateCents }).cents;
  const [entry] = await db.insert(timeEntries).values({ matterId: room.matterId, userId: h.user.id, workedOn: todayISO(), minutes: mins, description: desc, rateCents: rate ?? 0, billable }).returning({ id: timeEntries.id });
  // Si dos pestañas lo registran a la vez, solo una gana: la otra deshace su entrada.
  const won = await db.update(videoRooms).set({ timeEntryId: entry.id }).where(and(eq(videoRooms.id, roomId), isNull(videoRooms.timeEntryId))).returning({ id: videoRooms.id });
  if (!won[0]) {
    await db.delete(timeEntries).where(eq(timeEntries.id, entry.id));
    return { error: "Las horas de esta cita ya se registraron." };
  }
  const { ip } = await requestMeta();
  await logSecurityEvent("video_horas_registradas", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number} · ${mins} min` });
  // Sin revalidatePath: refrescaría esta pantalla y la tarjeta de cierre desaparecería («Esta cita ya terminó»).
  // /horas y el expediente se consultan en cada visita (no hay caché de páginas dinámicas).
  return { ok: "Horas registradas." };
}


const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/**
 * Manda al cliente el resumen de la cita (con el PDF adjunto) al correo que tiene en su ficha. Solo a ese correo, solo si
 * hay SMTP y la cita terminó. El texto va como lo dejó la abogada; nunca lleva notas internas ni otros datos del expediente.
 */
export async function emailSummaryAction(roomId: number, summary: string): Promise<{ ok?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "finalizada") return { error: DENIED };
  const c = getReminderConfig();
  if (!isSmtpConfigured(c)) return { error: "El servidor todavía no tiene correo configurado. Descargue el PDF o use WhatsApp." };
  const g = await guestOf(room.matterId);
  if (!g.email || !EMAIL_RE.test(g.email)) return { error: "El cliente no tiene un correo válido en su ficha." };
  const text = String(summary ?? "").trim().slice(0, 6000);
  if (text.length < 10) return { error: "Escriba el resumen antes de enviarlo." };
  // Un solo envío por minuto: evita dobles clics y reenvíos por error.
  const claimed = await db
    .update(videoRooms)
    .set({ summarySentAt: new Date() })
    .where(and(eq(videoRooms.id, roomId), sql`(${videoRooms.summarySentAt} is null or ${videoRooms.summarySentAt} < now() - interval '60 seconds')`))
    .returning({ id: videoRooms.id });
  if (!claimed[0]) return { error: "El resumen ya se envió hace un momento." };
  const data = await loadRoomReport(room, h.user.name, text);
  if (!data) {
    await db.update(videoRooms).set({ summarySentAt: room.summarySentAt }).where(eq(videoRooms.id, roomId));
    return { error: DENIED };
  }
  const pdf = await roomReportPdf(data);
  try {
    await sendMail(c, {
      to: g.email,
      subject: `${c.firmName}: resumen de su cita`,
      text: `${text}\n\nAdjuntamos el resumen en PDF.`,
      html: `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p><p>Adjuntamos el resumen en PDF.</p>`,
      attachments: [{ filename: roomReportFilename(h.matter.number, data.startedAt), content: pdf, contentType: "application/pdf" }],
    });
  } catch (err) {
    await db.update(videoRooms).set({ summarySentAt: room.summarySentAt }).where(eq(videoRooms.id, roomId));
    console.error("[citas] No se pudo enviar el resumen:", describeMailError(err, c));
    return { error: "No se pudo enviar el correo. Revise la configuración del correo o use el PDF." };
  }
  const { ip } = await requestMeta();
  await logSecurityEvent("video_resumen_enviado", { actorId: h.user.id, ip, detail: `Cita #${roomId} · expediente ${h.matter.number}` });
  // Sin revalidatePath: refrescaría esta pantalla y la tarjeta de cierre (con lo que la abogada acaba de escribir) se perdería.
  return { ok: `Resumen enviado a ${g.email}.` };
}


/**
 * Pide la firma de un documento del expediente DURANTE la cita: se crea la solicitud de firma de siempre (con su huella del documento)
 * y el cliente la firma dentro de la llamada. La contraseña no hace falta: quien entra a la sala con su enlace ya está identificado.
 * Una solicitud pendiente anterior de esta cita se revoca.
 */
export async function requestRoomSignatureAction(roomId: number, documentId: number): Promise<{ ok?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return { error: DENIED };
  if (!can(h.user, "clientes.gestionar")) return { error: "No tienes permiso para pedir firmas en este expediente." };
  const [d] = await db.select().from(documents).where(and(eq(documents.id, Number(documentId)), eq(documents.matterId, room.matterId))).limit(1);
  if (!d) return { error: "Ese documento no es de este expediente." };
  const kind = viewKind(d.name);
  if (kind !== "pdf" && kind !== "image") return { error: "Solo se pide la firma de un PDF o una imagen: el cliente tiene que poder leerlo en su teléfono." };
  const hash = await documentHash(d.storageKey);
  if (!hash) return { error: "No se pudo leer el documento. Intente de nuevo." };
  const title = cleanSignTitle(`Firma: ${d.name.replace(/\.[A-Za-z0-9]{2,5}$/, "")}`) ?? cleanSignTitle(d.name.slice(0, 100));
  if (!title) return { error: "El nombre del documento no sirve como título de la firma." };
  if (room.signRequestId) await db.update(signatureRequests).set({ revokedAt: new Date() }).where(and(eq(signatureRequests.id, room.signRequestId), isNull(signatureRequests.signedAt), isNull(signatureRequests.revokedAt)));
  const token = newRoomToken();
  const pw = await newSharePassword();
  const [row] = await db
    .insert(signatureRequests)
    .values({ matterId: room.matterId, documentId: d.id, title, documentHash: hash, tokenHash: hashRoomToken(token), passwordHash: pw.hash, expiresAt: new Date(Date.now() + 86_400_000), createdById: h.user.id })
    .returning({ id: signatureRequests.id });
  await db.update(videoRooms).set({ signRequestId: row.id, signTokenEnc: encryptSecret(token) }).where(eq(videoRooms.id, roomId));
  const { ip } = await requestMeta();
  await logSecurityEvent("firma_solicitada", { actorId: h.user.id, ip, detail: `Expediente ${h.matter.number} · «${title}» (#${row.id}) · pedida durante la cita #${roomId} · documento #${d.id}` });
  // Sin revalidatePath: refrescaría la sala.
  return { ok: "Se le pidió la firma al cliente." };
}

/** Retira la solicitud de firma pendiente de esta cita (una firma ya hecha se conserva). */
export async function cancelRoomSignatureAction(roomId: number): Promise<{ ok?: string; error?: string }> {
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  const h = room ? await host(room.matterId) : null;
  if (!room || !h || room.status !== "abierta") return { error: DENIED };
  if (room.signRequestId) {
    await db.update(signatureRequests).set({ revokedAt: new Date() }).where(and(eq(signatureRequests.id, room.signRequestId), isNull(signatureRequests.signedAt), isNull(signatureRequests.revokedAt)));
    const { ip } = await requestMeta();
    await logSecurityEvent("firma_revocada", { actorId: h.user.id, ip, detail: `Expediente ${h.matter.number} · solicitud #${room.signRequestId} retirada durante la cita #${roomId}` });
  }
  await db.update(videoRooms).set({ signRequestId: null, signTokenEnc: null }).where(eq(videoRooms.id, roomId));
  return { ok: "Se retiró la solicitud." };
}
