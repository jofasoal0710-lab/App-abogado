/**
 * Hojas de audiencia guardadas en el teléfono para verlas sin conexión (en el juzgado puede no haber señal).
 * Es una decisión de cada persona (botón «Guardar para usar sin conexión»), se guardan pocas y se borran al cerrar sesión.
 * El service worker (public/sw.js) usa la misma ruta y el mismo nombre de almacén.
 */
export const OFFLINE_CACHE = "bufete-hojas-v1";
export const OFFLINE_MAX_SHEETS = 8;
export const OFFLINE_STORAGE_PREFIX = "hoja-offline:";

const SHEET_PATH = /^\/agenda\/\d+\/hoja\/?$/;

export function isSheetPath(pathname: string): boolean {
  return SHEET_PATH.test(pathname);
}

/** De las rutas guardadas (la más antigua primero), cuáles hay que quitar para que no pasen del tope. */
export function overflowSheets(saved: string[], max = OFFLINE_MAX_SHEETS): string[] {
  return saved.length > max ? saved.slice(0, saved.length - max) : [];
}

/** Borra todo lo guardado: se usa al cerrar sesión, para no dejar datos de clientes en un teléfono ajeno. */
export async function clearOfflineSheets(): Promise<void> {
  try {
    if (typeof caches !== "undefined") await caches.delete(OFFLINE_CACHE);
  } catch {
    // sin acceso al almacén: no hay nada que borrar
  }
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(OFFLINE_STORAGE_PREFIX)) localStorage.removeItem(k);
  } catch {
    // el navegador no deja usar localStorage
  }
}
