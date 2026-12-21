/**
 * Citas en video: lógica pura (sin base de datos ni navegador), para probarla aislada.
 *
 * Idea general: la cita es de navegador a navegador (WebRTC). El servidor solo hace de buzón de señales
 * para que los dos navegadores se encuentren; el audio y el video no pasan por él. La grabación la hace
 * el navegador del abogado y solo puede existir mientras el cliente haya dado su consentimiento: el servidor
 * lo comprueba en cada trozo que recibe, no solo la pantalla.
 */
export const VIDEO_COOKIE = "cita_s";
/** Una cita puede durar como máximo este tiempo desde que se abre la sala (límite de seguridad). */
export const ROOM_MAX_HOURS = 6;
/** Validez del enlace del cliente: entre 1 hora y 7 días (por defecto, 24 horas). */
export const LINK_MIN_HOURS = 1;
export const LINK_MAX_HOURS = 24 * 7;
export const LINK_DEFAULT_HOURS = 24;
/** Si el cliente no da señales de vida en este tiempo, su lugar queda libre (por si recargó o se cortó la red). */
export const GUEST_STALE_MS = 25_000;
export const SIGNAL_MAX_BYTES = 16_000;
export const CHUNK_MAX_BYTES = 8 * 1024 * 1024;
export const GUEST_NAME_MAX = 60;

/** Un token válido tiene exactamente el formato que genera newRoomToken (lib/video-token.ts) (43 caracteres base64url). */
export const looksLikeRoomToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

/** Horas de validez del enlace: entero entre 1 y 168 (24 si no se indica). null si no es válido. */
export function linkHours(raw: string): number | null {
  if (raw.trim() === "") return LINK_DEFAULT_HOURS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= LINK_MIN_HOURS && n <= LINK_MAX_HOURS ? n : null;
}

export type RoomStatus = "abierta" | "finalizada" | "cancelada";
export type RoomState = { status: string; linkExpiresAt: Date; linkRevokedAt: Date | null; linkOpensAt?: Date | null };

/** Estado del enlace que se muestra al abogado. «aun_no»: la cita está programada y el enlace todavía no abre. */
export function roomLinkStatus(r: RoomState, now: Date): "activo" | "aun_no" | "caducado" | "finalizada" | "cancelada" | "revocado" {
  if (r.status === "finalizada") return "finalizada";
  if (r.status === "cancelada") return "cancelada";
  if (r.linkRevokedAt) return "revocado";
  if (r.linkExpiresAt.getTime() <= now.getTime()) return "caducado";
  if (r.linkOpensAt && r.linkOpensAt.getTime() > now.getTime()) return "aun_no";
  return "activo";
}

/** ¿Puede el cliente entrar a la sala con su enlace? (no antes de que abra). */
export const guestMayEnter = (r: RoomState, now: Date) => roomLinkStatus(r, now) === "activo";

/** ¿Puede el cliente ver la página de su cita (con la hora y los botones de confirmar), aunque todavía no abra la sala? */
export const guestMayView = (r: RoomState, now: Date) => {
  const st = roomLinkStatus(r, now);
  return st === "activo" || st === "aun_no";
};

/** Nombre que el cliente escribe al entrar: sin caracteres de control ni espacios de más. */
export function cleanGuestName(raw: unknown): string | null {
  const s = String(raw ?? "")
    .replace(/[\t\n\r]+/g, " ")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, GUEST_NAME_MAX);
  return s.length >= 2 ? s : null;
}

/** ¿Está libre el lugar del cliente? (nadie, o lleva demasiado sin dar señales). */
export function guestSlotFree(lastSeen: Date | null, now: Date): boolean {
  return !lastSeen || now.getTime() - lastSeen.getTime() > GUEST_STALE_MS;
}

/* ---------------- Consentimiento de la grabación ---------------- */

export type ConsentState = "ninguno" | "solicitado" | "aceptado" | "rechazado" | "revocado";
export type ConsentAction = "solicitar" | "aceptar" | "rechazar" | "revocar" | "detener";
export type Side = "host" | "guest";

/**
 * Quién puede hacer qué y cuál es el estado siguiente (null = no permitido).
 *  - solo el abogado solicita; solo el cliente acepta, rechaza o revoca;
 *  - aceptar y rechazar solo tienen sentido sobre una solicitud abierta;
 *  - al detener (por cualquiera, o al salir de la sala) el permiso se agota: otra grabación pide otro permiso.
 */
export function nextConsent(currentRaw: string, action: ConsentAction, side: Side): ConsentState | null {
  const current = currentRaw as ConsentState;
  switch (action) {
    case "solicitar":
      return side === "host" && current !== "aceptado" ? "solicitado" : null;
    case "aceptar":
      return side === "guest" && current === "solicitado" ? "aceptado" : null;
    case "rechazar":
      return side === "guest" && current === "solicitado" ? "rechazado" : null;
    case "revocar":
      return side === "guest" && current === "aceptado" ? "revocado" : null;
    case "detener":
      return current === "aceptado" ? "ninguno" : null;
  }
}

export const canStartRecording = (c: string) => c === "aceptado";

export const CONSENT_VERSION = "2026-12-v1";

/**
 * Texto que ve el cliente antes de decidir. Se guarda la versión con cada respuesta, para poder demostrar
 * qué se le explicó. El consentimiento ha de ser libre, informado, específico y revocable (Ley 8968, Costa Rica).
 */
export function consentText(firm: string, lawyer: string) {
  return {
    version: CONSENT_VERSION,
    title: "¿Permite que se grabe esta cita?",
    paragraphs: [
      `${lawyer} (${firm}) le pide permiso para grabar el audio y el video de esta cita.`,
      "Para qué: dejar constancia de lo hablado en su expediente y no depender de apuntes.",
      "Quién la verá: solo las personas del despacho con acceso a su expediente. No se publica ni se entrega a terceros salvo que la ley o una autoridad lo exija.",
      "Es voluntario: si responde «No», la cita continúa igual, sin ninguna consecuencia.",
      "Puede cambiar de opinión: mientras se graba, verá un aviso en rojo y un botón para detener la grabación cuando quiera.",
    ],
    accept: "Sí, acepto que se grabe",
    reject: "No, no quiero que se grabe",
  } as const;
}

/* ---------------- Señales entre navegadores ---------------- */

export const SIGNAL_KINDS = ["hello", "offer", "answer", "ice", "hangup"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];
export const isSignalKind = (k: unknown): k is SignalKind => typeof k === "string" && (SIGNAL_KINDS as readonly string[]).includes(k);

/** La señal es un JSON de tamaño razonable (descripciones de sesión y candidatos ICE). */
export function validSignalPayload(payload: unknown): payload is string {
  if (typeof payload !== "string" || payload.length === 0 || payload.length > SIGNAL_MAX_BYTES) return false;
  try {
    const v = JSON.parse(payload);
    return v !== null && typeof v === "object";
  } catch {
    return false;
  }
}

/* ---------------- Servidores ICE ---------------- */

export type IceServer = { urls: string | string[]; username?: string; credential?: string };
/**
 * Sin VIDEO_ICE_SERVERS: STUN público y un TURN público compartido (Open Relay, con credenciales publicadas por el
 * propio servicio). El TURN solo retransmite paquetes ya cifrados de extremo a extremo (DTLS-SRTP), pero es
 * gratuito y compartido: puede ser lento o desaparecer. Para uso real, definir VIDEO_ICE_SERVERS con un TURN propio.
 */
export const DEFAULT_ICE: IceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  {
    urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:80?transport=tcp", "turn:openrelay.metered.ca:443", "turns:openrelay.metered.ca:443?transport=tcp"],
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

/**
 * Servidores STUN/TURN desde la variable VIDEO_ICE_SERVERS (JSON). Sin configurar, solo STUN público:
 * suficiente en la mayoría de redes, pero no atraviesa los NAT más estrictos (para eso hace falta un TURN).
 */
export function parseIceServers(raw: string | undefined): IceServer[] {
  if (!raw || !raw.trim()) return DEFAULT_ICE;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return DEFAULT_ICE;
    const ok: IceServer[] = [];
    for (const s of arr.slice(0, 8)) {
      const urls = typeof s?.urls === "string" ? [s.urls] : Array.isArray(s?.urls) ? s.urls : [];
      const clean = urls.filter((u: unknown): u is string => typeof u === "string" && /^(stun|turn|turns):[\w.\-:%]+(\?transport=(udp|tcp))?$/i.test(u));
      if (clean.length === 0) continue;
      const item: IceServer = { urls: clean.length === 1 ? clean[0] : clean };
      if (typeof s.username === "string") item.username = s.username;
      if (typeof s.credential === "string") item.credential = s.credential;
      ok.push(item);
    }
    return ok.length ? ok : DEFAULT_ICE;
  } catch {
    return DEFAULT_ICE;
  }
}

/* ---------------- Grabación ---------------- */

const MIME_CANDIDATES: { mime: string; ext: "webm" | "mp4" }[] = [
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
  { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
];

/** El primer formato de grabación que el navegador sabe producir. */
export function pickRecorderMime(isSupported: (mime: string) => boolean): { mime: string; ext: "webm" | "mp4" } | null {
  return MIME_CANDIDATES.find((c) => isSupported(c.mime)) ?? null;
}

/** Tipo MIME guardado en el documento (sin los códecs). */
export const containerMime = (ext: "webm" | "mp4") => (ext === "mp4" ? "video/mp4" : "video/webm");
export const isRecordingExt = (ext: string): ext is "webm" | "mp4" => ext === "webm" || ext === "mp4";

/** Tope de tamaño de cada grabación (MB). Al llegar, se corta y puede empezarse otra parte con un permiso nuevo. */
export function maxRecordingBytes(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.VIDEO_MAX_RECORDING_MB);
  const mb = Number.isFinite(n) && n >= 5 && n <= 400 ? n : 100;
  return Math.floor(mb * 1024 * 1024);
}

/** Calidad moderada (unos 3-4 MB por minuto): una conversación se entiende bien y 30 minutos caben en el tope. */
export const RECORDER_VIDEO_BPS = 700_000;
export const RECORDER_AUDIO_BPS = 48_000;
export const RECORDER_TIMESLICE_MS = 5_000;

export type ChunkCheck = { ok: true } | { ok: false; status: number; error: string };

/** Valida un trozo recibido: orden consecutivo, tamaño de cada trozo y tope total. */
export function checkChunk(input: { seq: number; nextSeq: number; size: number; totalSoFar: number; maxTotal: number }): ChunkCheck {
  const { seq, nextSeq, size, totalSoFar, maxTotal } = input;
  if (!Number.isInteger(seq) || seq < 0) return { ok: false, status: 400, error: "Número de trozo no válido." };
  if (size <= 0) return { ok: false, status: 400, error: "Trozo vacío." };
  if (size > CHUNK_MAX_BYTES) return { ok: false, status: 413, error: "Trozo demasiado grande." };
  if (seq < nextSeq) return { ok: true }; // reenvío de un trozo que ya se tenía: se ignora sin error
  if (seq !== nextSeq) return { ok: false, status: 409, error: "Falta un trozo anterior." };
  if (totalSoFar + size > maxTotal) return { ok: false, status: 413, error: "Se alcanzó el tamaño máximo de la grabación." };
  return { ok: true };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(ss)}` : `${two(m)}:${two(ss)}`;
}

/** Nombre del documento donde queda la grabación. */
export function recordingDocName(matterNumber: string, startedAt: Date, part: number, ext: string, tz = "America/Costa_Rica"): string {
  const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(startedAt);
  const stamp = fmt.replace(":", "-").replace(" ", " ");
  return `Cita en video ${matterNumber} ${stamp}${part > 1 ? ` (parte ${part})` : ""}.${ext}`;
}

/**
 * ¿Se puede eliminar esta cita de la lista? Solo si no quedó ninguna grabación guardada (eso es prueba del
 * expediente) y nadie la está usando ahora mismo (ni la abogada ni el cliente han dado señales hace poco).
 */
export function roomDeletable(
  room: { status: string; hostSeenAt: Date | null; guestSeenAt: Date | null },
  savedRecordings: number,
  now: Date = new Date(),
): boolean {
  if (savedRecordings > 0) return false;
  const live = (d: Date | null) => !!d && now.getTime() - d.getTime() <= GUEST_STALE_MS;
  return !(room.status === "abierta" && (live(room.hostSeenAt) || live(room.guestSeenAt)));
}

/** «No funcionó»: nadie del lado del cliente llegó a entrar, no hay grabación y ya no está abierta. */
export function roomNeverHappened(room: { status: string; guestName: string | null; startedAt: Date | null }, savedRecordings: number): boolean {
  return room.status !== "abierta" && savedRecordings === 0 && !room.guestName && !room.startedAt;
}
