/**
 * Firma del cliente desde el teléfono: reglas puras.
 * Es una firma MANUSCRITA CAPTURADA (trazo + nombre + últimos dígitos de la cédula + fecha + huella del documento):
 * deja constancia de quién, cuándo y qué documento, pero NO es una firma digital certificada (Ley 8454).
 */

export const SIGN_COOKIE = "sig_s";
export const SIGN_UNLOCK_COOKIE = "sig_u";
export const SIGN_SESSION_SECONDS = 2 * 3600;
export const SIGN_MAX_DAYS = 30;
export const SIGN_DEFAULT_DAYS = 7;
export const SIGN_PASSWORD_TRIES = 6;
export const SIGN_PNG_MAX_BYTES = 300 * 1024;

export const looksLikeSignToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

export function signDays(raw: string | number | null | undefined): number | null {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= SIGN_MAX_DAYS ? n : null;
}

/** Título de lo que se firma: 3 a 120 caracteres visibles, sin marcado. */
export function cleanSignTitle(raw: string): string | null {
  const t = raw.replace(/[<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return t.length >= 3 && t.length <= 120 ? t : null;
}

/** Nombre de quien firma: 5 a 80 caracteres, al menos dos palabras (nombre y apellido), sin dígitos ni marcado. */
export function cleanSignerName(raw: string): string | null {
  const t = raw.replace(/[<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (t.length < 5 || t.length > 80 || /\d/.test(t)) return null;
  return t.split(" ").filter((w) => w.length >= 2).length >= 2 ? t : null;
}

/** Últimos 4 dígitos de la cédula: exactamente cuatro números. */
export function cleanIdLast4(raw: string): string | null {
  const t = raw.replace(/\s+/g, "");
  return /^\d{4}$/.test(t) ? t : null;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** El trazo que manda el navegador (data:image/png;base64,…): se valida el tipo real por sus primeros bytes y el tamaño. */
export function parseSignaturePng(dataUrl: string): { base64: string; bytes: number } | null {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl.trim());
  if (!m) return null;
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 200 || buf.length > SIGN_PNG_MAX_BYTES) return null;
  if (!PNG_MAGIC.every((b, i) => buf[i] === b)) return null;
  return { base64: m[1], bytes: buf.length };
}

export type SignState = { revokedAt: Date | null; expiresAt: Date; signedAt: Date | null };
export function signStatus(s: SignState, now: Date): "firmada" | "revocada" | "caducada" | "pendiente" {
  if (s.signedAt) return "firmada";
  if (s.revokedAt) return "revocada";
  return s.expiresAt.getTime() <= now.getTime() ? "caducada" : "pendiente";
}
