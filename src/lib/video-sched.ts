/**
 * Citas en video: agendar, invitar, recordar y resumir (lógica pura, sin base de datos ni navegador).
 *
 * El texto de cada mensaje se arma aquí para poder probarlo: lo que la abogada envía por WhatsApp debe decir
 * bien el día, la hora y el enlace, y no debe contener nada del expediente (solo el nombre y la cita).
 */
export const DEFAULT_CALL_MINUTES = 30;
export const MIN_CALL_MINUTES = 5;
export const MAX_CALL_MINUTES = 240;
/** El enlace del cliente se abre unos minutos antes de la hora y caduca poco después de que termine. */
export const LINK_OPENS_BEFORE_MIN = 15;
export const LINK_GRACE_AFTER_MIN = 30;
/** Mientras no pase este tiempo desde la hora de la cita, se considera «próxima» o «en curso». */
export const UPCOMING_WINDOW_MIN = 48 * 60;

/** Duración de la cita en minutos: entero entre 5 y 240 (30 si se deja vacío). null si no es válida. */
export function callMinutes(raw: string): number | null {
  if (raw.trim() === "") return DEFAULT_CALL_MINUTES;
  const n = Number(raw);
  return Number.isInteger(n) && n >= MIN_CALL_MINUTES && n <= MAX_CALL_MINUTES ? n : null;
}

/** Ventana en la que el enlace del cliente funciona para una cita programada. */
export function callWindow(startsAt: Date, minutes: number): { opensAt: Date; expiresAt: Date } {
  return {
    opensAt: new Date(startsAt.getTime() - LINK_OPENS_BEFORE_MIN * 60_000),
    expiresAt: new Date(startsAt.getTime() + (minutes + LINK_GRACE_AFTER_MIN) * 60_000),
  };
}

/** «martes 22 de diciembre, 3:00 p. m.» (en la hora del servidor, que es la del despacho). */
export function formatWhen(d: Date): string {
  const day = d.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" });
  const hour = d.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ");
  return `${day}, ${hour}`;
}

export type InviteInput = { guest?: string | null; lawyer: string; firm: string; startsAt: Date | null; minutes?: number; link: string };

export const hello = (guest?: string | null) => {
  const first = (guest ?? "").trim();
  return first ? `Hola ${first},` : "Hola,";
};

/** Mensaje con la invitación, listo para WhatsApp o correo. */
export function inviteText(o: InviteInput): string {
  const when = o.startsAt ? `Quedamos para el ${formatWhen(o.startsAt)}${o.minutes ? ` (unos ${o.minutes} minutos)` : ""}.` : "Le comparto el enlace para nuestra cita en video.";
  return [
    `${hello(o.guest)} le escribe ${o.lawyer}, de ${o.firm}.`,
    when,
    `Enlace de la cita: ${o.link}`,
    o.startsAt ? `El enlace se abre ${LINK_OPENS_BEFORE_MIN} minutos antes. Al abrirlo podrá confirmar su asistencia y añadir la cita a su calendario.` : "",
    "Solo necesita su teléfono o computadora con cámara y micrófono. No necesita cuenta ni instalar nada.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Recordatorio para el cliente: el día anterior o una hora antes. */
export function reminderText(kind: "dia" | "hora", o: InviteInput): string {
  const when = o.startsAt ? formatWhen(o.startsAt) : "";
  const lead = kind === "dia" ? `le recuerdo que mañana tenemos nuestra cita en video (${when}).` : `le recuerdo que dentro de una hora, a las ${o.startsAt ? o.startsAt.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ") : ""}, tenemos nuestra cita en video.`;
  return [`${hello(o.guest)} ${lead}`, `Entre desde este enlace: ${o.link}`, "Si no puede conectarse, avíseme por este medio."].join("\n");
}

/** Número para wa.me: solo dígitos; a un número de 8 dígitos se le antepone el 506. null si no parece un teléfono. */
export function waPhone(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D+/g, "");
  if (d.length === 8) return `506${d}`;
  if (d.length >= 11 && d.length <= 14) return d;
  return null;
}

export const waLink = (text: string, phone?: string | null) => `https://wa.me/${waPhone(phone) ?? ""}?text=${encodeURIComponent(text)}`;

/** Resumen para el cliente a partir de las notas de la cita: una viñeta por línea no vacía. */
export function summaryText(o: { guest?: string | null; lawyer: string; firm: string; when: Date; notes: string }): string {
  const day = o.when.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" });
  const items = o.notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s\-*•·]+/, "").trim())
    .filter(Boolean)
    .slice(0, 20);
  return [
    `${hello(o.guest)} gracias por la cita de ${day}.`,
    items.length ? "Esto es lo que conversamos:" : "Quedo atento a cualquier consulta sobre lo que conversamos.",
    ...items.map((i) => `• ${i}`),
    items.length ? "Cualquier duda, me escribe por este medio." : "",
    `${o.lawyer} · ${o.firm}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export type RoomMoment = { scheduledAt: Date | null; durationMinutes: number; status: string };

/** ¿Está esta cita programada para pronto (o ya en curso)? Para el aviso del panel. */
export function startsSoon(r: RoomMoment, now: Date, withinMin = UPCOMING_WINDOW_MIN): boolean {
  if (r.status !== "abierta" || !r.scheduledAt) return false;
  const start = r.scheduledAt.getTime();
  const end = start + (r.durationMinutes + LINK_GRACE_AFTER_MIN) * 60_000;
  return now.getTime() <= end && start - now.getTime() <= withinMin * 60_000;
}

/** Texto corto de cuánto falta («en 12 min», «ahora», «en 3 h», «mañana»). */
export function untilText(start: Date, now: Date): string {
  const min = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (min <= -1) return "en curso";
  if (min <= 1) return "ahora";
  if (min < 60) return `en ${min} min`;
  if (min < 24 * 60) return `en ${Math.round(min / 60)} h`;
  return min < 48 * 60 ? "mañana" : `en ${Math.round(min / (24 * 60))} días`;
}

export type GuestConfirmation = "pendiente" | "confirmada" | "otra_hora";
export const confirmationLabel = (c: string): string => (c === "confirmada" ? "Confirmó" : c === "otra_hora" ? "Pidió otra hora" : "Sin confirmar");

/** Calidad de la conexión a partir de una muestra de estadísticas WebRTC. */
export type NetSample = { lossPct: number; rttMs: number | null; jitterMs: number | null };
export type Quality = "buena" | "regular" | "debil";
export function connectionQuality(s: NetSample): Quality {
  if (s.lossPct >= 8 || (s.rttMs ?? 0) >= 700 || (s.jitterMs ?? 0) >= 120) return "debil";
  if (s.lossPct >= 3 || (s.rttMs ?? 0) >= 350 || (s.jitterMs ?? 0) >= 60) return "regular";
  return "buena";
}
/** Aviso persistente solo si la conexión es débil en dos muestras seguidas (evita parpadeos). */
export const weakConnection = (recent: Quality[]): boolean => recent.length >= 2 && recent.slice(-2).every((q) => q === "debil");
