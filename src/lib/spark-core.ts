// Ayudas puras para las mini gráficas del panel.

/** Rellena con ceros los días sin datos: devuelve `days` valores, del más antiguo al más reciente (`end` incluido). */
export function dailySeries(rows: { day: string; n: number }[], days: number, end: Date): number[] {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.n) || 0]));
  const out: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push(byDay.get(key) ?? 0);
  }
  return out;
}

/** Del mismo modo, pero hacia adelante: `days` valores desde `start` (incluido). */
export function forwardSeries(rows: { day: string; n: number }[], days: number, start: Date): number[] {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.n) || 0]));
  const out: number[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push(byDay.get(key) ?? 0);
  }
  return out;
}

/** Alturas (0 a 1) para dibujar barras; una serie toda en cero queda plana. */
export function normalize(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? Math.max(0, v) / max : 0));
}

/** Puntos de una línea (x e y en 0..1, con y=0 arriba) para dibujar la tendencia. */
export function linePoints(values: number[]): { x: number; y: number }[] {
  if (values.length === 0) return [];
  const norm = normalize(values);
  return norm.map((v, i) => ({ x: values.length === 1 ? 0.5 : i / (values.length - 1), y: 1 - v }));
}
