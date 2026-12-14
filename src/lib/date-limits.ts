/**
 * Límites razonables para las fechas que escribe una persona. Sin ellos, una fecha como 9999-12-31
 * pasa las validaciones de formato y llega a cálculos (días hábiles, plazos) que no están pensados
 * para ella. Sin dependencias de servidor.
 */
export const MIN_DATE = "1900-01-01";
export const MAX_DATE = "2100-12-31";

/** Fecha ISO (AAAA-MM-DD) real y dentro de 1900-2100. */
export function isSaneISODate(s: unknown, min: string = MIN_DATE, max: string = MAX_DATE): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  if (s < min || s > max) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Fecha base de un cómputo de plazos (notificación, hecho, etc.): 1990-2090, para que el plazo resultante siga dentro de 1900-2100. */
export const DEADLINE_MIN = "1990-01-01";
export const DEADLINE_MAX = "2090-12-31";
export const isDeadlineBase = (s: unknown): s is string => isSaneISODate(s, DEADLINE_MIN, DEADLINE_MAX);

/** Devuelve `s` si es una fecha razonable; si no, `fallback`. */
export function saneISOOr(s: string | undefined | null, fallback: string): string {
  return s && isSaneISODate(s) ? s : fallback;
}

/** Año de una fecha con hora (en la zona del servidor), o NaN. */
export const yearOf = (d: Date) => d.getFullYear();

/** Mensaje estándar para una fecha fuera de rango. */
export const dateRangeMessage = (min: string = MIN_DATE, max: string = MAX_DATE) =>
  `La fecha debe estar entre ${min.slice(0, 4)} y ${max.slice(0, 4)}`;

/** Fecha ISO de hoy más `days` días (UTC; suficiente para topes de «no futuro»). */
export function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
}
