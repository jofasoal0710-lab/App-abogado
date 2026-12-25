// Expedientes abiertos hace poco, guardados solo en este navegador (no viajan al servidor).
export const RECENT_KEY = "exp-recientes";
export const RECENT_MAX = 5;
export type RecentMatter = { id: number; number: string; title: string };

export function cleanRecent(raw: unknown): RecentMatter[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentMatter[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { id, number, title } = r as Record<string, unknown>;
    if (!Number.isInteger(id) || (id as number) < 1 || typeof number !== "string" || typeof title !== "string") continue;
    if (out.some((x) => x.id === id)) continue;
    out.push({ id: id as number, number: number.slice(0, 40), title: title.slice(0, 120) });
    if (out.length === RECENT_MAX) break;
  }
  return out;
}

/** El expediente recién abierto va primero; si ya estaba, sube; se guardan como mucho 5. */
export function pushRecent(list: RecentMatter[], m: RecentMatter): RecentMatter[] {
  return cleanRecent([m, ...list.filter((x) => x.id !== m.id)]);
}
