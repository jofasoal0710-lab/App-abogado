/**
 * Presentar el expediente en una cita en video (como «compartir pantalla» en Teams, pero solo dentro de la app
 * y solo del expediente de la cita). Reglas puras, sin acceso a la base de datos ni al navegador.
 */

/** Lo que se puede mostrar: el expediente de la cita y sus documentos y escritos. */
export type ShareScope = { matterId: number; number: string; docs: number[]; writings: number[] };

/** Tope de documentos y escritos que se envían al navegador como «permitidos». */
export const SCOPE_MAX_IDS = 5000;

/** Sin señales de la abogada durante este tiempo, el servidor deja de presentar (cierre brusco, sin red). */
export const SHARE_HOST_FRESH_MS = 8_000;

const ID = /^\d+$/;

/**
 * ¿Puede mostrarse esta dirección dentro del marco que se presenta? Solo:
 *  - el expediente de la cita y lo que cuelga de él (/expedientes/<id>/…),
 *  - un documento o un escrito DE ESE expediente (y sus visores y descargas),
 *  - «about:blank» (el marco vacío).
 * Todo lo demás (otro expediente, clientes, facturas, el panel, otro sitio…) queda bloqueado.
 * Se compara por segmentos exactos: /expedientes/31 no es /expedientes/3.
 */
export function isAllowedTarget(href: string, origin: string, scope: Pick<ShareScope, "matterId" | "docs" | "writings">): boolean {
  let u: URL;
  try {
    u = new URL(href, origin);
  } catch {
    return false;
  }
  if (u.href === "about:blank") return true;
  if (u.origin !== origin) return false;
  const parts = u.pathname.split("/").slice(1);
  if (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();
  if (parts.some((p) => p === "" || p === "." || p === "..")) return false;
  const [a, b, c] = parts;
  if (a === "expedientes") return b === String(scope.matterId);
  if (a === "documentos") return parts.length === 2 && ID.test(b!) && scope.docs.includes(Number(b));
  if (a === "escritos") return parts.length === 2 && ID.test(b!) && scope.writings.includes(Number(b));
  if (a === "api" && (b === "documentos" || b === "escritos") && c && ID.test(c)) return (b === "documentos" ? scope.docs : scope.writings).includes(Number(c));
  return false;
}

/** Qué decir (a la abogada) cuando se bloqueó la pantalla. Sin dirección completa: solo el tipo de lugar. */
export function blockedWhere(href: string, origin: string): string {
  try {
    const u = new URL(href, origin);
    if (u.origin !== origin) return "otro sitio web";
    const a = u.pathname.split("/")[1] ?? "";
    if (a === "expedientes") return "otro expediente";
    if (a === "clientes") return "los clientes";
    if (a === "facturas" || a === "cobros" || a === "tarifario") return "la facturación";
    if (a === "documentos") return "un documento de otro expediente";
    if (a === "escritos") return "un escrito de otro expediente";
    if (a === "") return "el panel";
    return "otra sección de la app";
  } catch {
    return "otra sección de la app";
  }
}

/** ¿Se puede presentar el expediente desde este navegador? Hace falta captura de una pestaña limitada a un elemento (Chrome o Edge en computadora). */
export function canShareHere(nav: { mediaDevices?: { getDisplayMedia?: unknown } }, win: { RestrictionTarget?: unknown; CropTarget?: unknown }): boolean {
  return typeof nav.mediaDevices?.getDisplayMedia === "function" && (typeof win.RestrictionTarget === "function" || typeof win.CropTarget === "function");
}
