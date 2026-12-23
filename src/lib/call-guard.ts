/**
 * Mientras alguien está en una cita en video, salir de la sala (atrás, un enlace del menú, un atajo de teclado)
 * desconectaría la llamada. La sala marca la página con `data-in-call` y escucha este evento para preguntar antes.
 */
export const LEAVE_REQUEST_EVENT = "app:leave-request";

export const inCall = (): boolean => typeof document !== "undefined" && document.documentElement.dataset.inCall === "1";

/** Va a `href`; si hay una llamada en curso, pide confirmación a la sala en vez de salir. */
export function navigateGuarded(router: { push(href: string): void }, href: string): void {
  if (inCall()) {
    window.dispatchEvent(new CustomEvent(LEAVE_REQUEST_EVENT, { detail: { href } }));
    return;
  }
  router.push(href);
}

/** ¿Este clic en un enlace sacaría de la sala? (mismo sitio, otra dirección, sin abrir otra pestaña ni descargar). */
export function leavesRoom(a: { href: string; target?: string; hasAttribute(n: string): boolean }, here: { origin: string; pathname: string; search: string }): string | null {
  if (a.target === "_blank" || a.hasAttribute("download")) return null;
  let u: URL;
  try {
    u = new URL(a.href, here.origin + here.pathname + here.search);
  } catch {
    return null;
  }
  if (u.origin !== here.origin) return null; // un sitio externo lo detiene el aviso del propio navegador
  if (u.pathname === here.pathname && u.search === here.search) return null; // un ancla dentro de la misma página
  return u.pathname + u.search + u.hash;
}
