/** Reglas puras del enlace con el que un cliente ve una grabación (sin acceso a la base de datos ni a node:crypto). */

export const SHARE_COOKIE = "rec_s";
export const SHARE_UNLOCK_COOKIE = "rec_u";
export const SHARE_SESSION_SECONDS = 6 * 3600;
export const SHARE_MAX_DAYS = 30;
export const SHARE_DEFAULT_DAYS = 7;
/** Intentos de contraseña por enlace y por dirección IP cada 15 minutos. */
export const SHARE_PASSWORD_TRIES = 6;

export const looksLikeShareToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

/** Días de validez: entero de 1 a 30; si no, null. */
export function shareDays(raw: string | number | null | undefined): number | null {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= SHARE_MAX_DAYS ? n : null;
}

/** Nombre de la persona a quien va el enlace: sin saltos de línea ni signos de marcado, 2 a 60 caracteres. */
export function cleanShareLabel(raw: string): string | null {
  const t = raw.replace(/[\t\r\n]+/g, " ").replace(/[<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return t.length >= 2 ? t : null;
}

export type ShareState = { revokedAt: Date | null; expiresAt: Date };
export function shareStatus(s: ShareState, now: Date): "activo" | "revocado" | "caducado" {
  if (s.revokedAt) return "revocado";
  return s.expiresAt.getTime() <= now.getTime() ? "caducado" : "activo";
}

/** Alfabeto sin letras que se confunden (0/O, 1/l/I) para que el cliente pueda copiar la contraseña sin errores. */
export const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Formato visible de una contraseña de 10 caracteres: «abcde-fghjk». */
export function formatSharePassword(raw: string): string {
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/** Lo que escribe el cliente: sin mayúsculas, espacios ni guiones, para no fallar por detalles de teclado. */
export function normalizeSharePassword(input: string): string {
  return input.toLowerCase().replace(/[\s-]+/g, "");
}
