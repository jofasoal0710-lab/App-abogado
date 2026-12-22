/**
 * Informe de uso: qué pantallas se visitan y dónde fallan. Solo se guarda la RUTA genérica (los números
 * y códigos se reemplazan por «:id»), nunca el contenido de las pantallas ni datos de clientes.
 */
export const MAX_PATH_LEN = 60;
const SEGMENT = /^[a-z][a-z-]{0,23}$/;

/** Normaliza una ruta de la app; devuelve null si no es una ruta que valga la pena contar. */
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.split(/[?#]/)[0].toLowerCase();
  if (!path.startsWith("/") || path.length > 200) return null;
  const segs = path.split("/").filter(Boolean);
  if (segs.length > 5) return null;
  const out: string[] = [];
  for (const s of segs) {
    if (/\d/.test(s) || s.length > 24) out.push(":id");
    else if (SEGMENT.test(s)) out.push(s);
    else return null;
  }
  const result = "/" + out.join("/");
  return result.length <= MAX_PATH_LEN ? result : null;
}

export type UsageRow = { path: string; views: number; errors: number; users: number };

/** Pantallas con errores que se repiten: más de `min` errores en el periodo, de más a menos. */
export function problemScreens(rows: UsageRow[], min = 1): UsageRow[] {
  return rows.filter((r) => r.errors >= min).sort((a, b) => b.errors - a.errors || b.views - a.views);
}

/** Tasa de error (0–100) redondeada; 0 sin visitas. */
export function errorRate(r: { views: number; errors: number }): number {
  const total = r.views + r.errors;
  return total === 0 ? 0 : Math.round((r.errors * 100) / total);
}
