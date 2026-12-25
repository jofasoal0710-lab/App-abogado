/** Opinión del cliente al cerrar un expediente: reglas puras (sin base de datos). */

export const FEEDBACK_DAYS = 30;
export const FEEDBACK_COMMENT_MAX = 1000;

/** Estrellas de 1 a 5 (enteros); cualquier otra cosa no vale. */
export function cleanRating(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

export function cleanComment(v: unknown): string | null {
  const s = String(v ?? "").replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, FEEDBACK_COMMENT_MAX);
  return s || null;
}

/** El token tiene la forma de los que genera la app (base64url de 32 bytes): evita consultar la base con basura. */
export const looksLikeFeedbackToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);

export type FeedbackStatus = "pendiente" | "contestada" | "caducada";

export function feedbackStatus(r: { answeredAt: Date | null; expiresAt: Date }, now = new Date()): FeedbackStatus {
  if (r.answeredAt) return "contestada";
  return r.expiresAt.getTime() <= now.getTime() ? "caducada" : "pendiente";
}

/** Mensaje para el cliente (trato de «usted»), con el nombre solo si es una persona física. */
export function feedbackMessage(o: { guest: string | null; firm: string; link: string }): string {
  return `${o.guest ? `Hola ${o.guest}` : "Hola"}, gracias por confiar en ${o.firm}.\n\n¿Nos regala un minuto para contarnos cómo le fue? Solo son unas estrellas y, si quiere, un comentario:\n${o.link}\n\nSu opinión nos ayuda a mejorar.`;
}

/** Promedio con un decimal (o null si no hay opiniones). */
export function averageRating(ratings: number[]): number | null {
  const ok = ratings.filter((r) => Number.isInteger(r) && r >= 1 && r <= 5);
  return ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 10) / 10 : null;
}

export const stars = (n: number) => "★".repeat(Math.max(0, Math.min(5, n))) + "☆".repeat(5 - Math.max(0, Math.min(5, n)));
