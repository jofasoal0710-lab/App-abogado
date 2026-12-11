/**
 * Línea de tiempo del expediente: junta en un solo orden (lo más reciente primero) lo que pasó en el caso.
 * Sin base de datos: recibe las filas ya leídas.
 */

export const TIMELINE_KINDS = {
  nota: "Notas",
  notificacion: "Notificaciones",
  plazo: "Plazos y agenda",
  escrito: "Escritos",
  documento: "Documentos",
  horas: "Horas",
  cobro: "Facturas y pagos",
} as const;
export type TimelineKind = keyof typeof TIMELINE_KINDS;

export type TimelineItem = { kind: TimelineKind; at: Date; title: string; detail?: string | null; href?: string; done?: boolean; upcoming?: boolean };

/** «AAAA-MM-DD» (columnas de fecha sin hora) → mediodía de ese día, para ordenarlo junto a lo que tiene hora. */
export function dayToDate(d: string | Date): Date {
  if (d instanceof Date) return d;
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, dd ?? 1, 12, 0, 0);
}

export function buildTimeline(items: TimelineItem[], opts: { kind?: string | null; limit?: number; now?: number } = {}): { items: TimelineItem[]; counts: Record<TimelineKind, number> } {
  const counts = Object.fromEntries(Object.keys(TIMELINE_KINDS).map((k) => [k, 0])) as Record<TimelineKind, number>;
  for (const i of items) counts[i.kind]++;
  const kind = opts.kind && opts.kind in TIMELINE_KINDS ? (opts.kind as TimelineKind) : null;
  const filtered = (kind ? items.filter((i) => i.kind === kind) : items).slice().sort((a, b) => b.at.getTime() - a.at.getTime() || a.title.localeCompare(b.title));
  const now = opts.now ?? Date.now();
  return { items: filtered.slice(0, opts.limit ?? 300).map((i) => ({ ...i, upcoming: i.at.getTime() > now })), counts };
}

/** Agrupa por mes («diciembre de 2026») para pintar separadores. */
export function groupByMonth(items: TimelineItem[], locale = "es-CR"): { label: string; items: TimelineItem[] }[] {
  const out: { label: string; items: TimelineItem[] }[] = [];
  for (const i of items) {
    const raw = i.at.toLocaleDateString(locale, { month: "long", year: "numeric" });
    const label = raw.charAt(0).toUpperCase() + raw.slice(1);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(i);
    else out.push({ label, items: [i] });
  }
  return out;
}
