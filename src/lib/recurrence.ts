/**
 * Eventos que se repiten. Al crear un evento con repetición se generan las ocurrencias como eventos
 * normales (así los recordatorios, el calendario y los avisos no cambian), unidos por un mismo `seriesId`.
 * Este módulo solo calcula las fechas; no toca la base de datos.
 */
import { isBusinessDayCR } from "./cr-holidays";

export const REPEAT_RULES = {
  diaria: "Todos los días",
  habiles: "Cada día hábil (lunes a viernes, sin feriados)",
  semanal: "Cada semana",
  quincenal: "Cada dos semanas",
  mensual: "Cada mes (mismo día)",
  anual: "Cada año",
} as const;
export type RepeatRule = keyof typeof REPEAT_RULES;
export const isRepeatRule = (v: unknown): v is RepeatRule => typeof v === "string" && Object.prototype.hasOwnProperty.call(REPEAT_RULES, v);

/** Máximo de ocurrencias por serie y alcance en el tiempo: una serie sin tope llenaría la agenda. */
export const MAX_OCCURRENCES = 60;
export const MAX_SPAN_YEARS = 3;

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Suma meses conservando el día; si el mes no lo tiene (31 de febrero) usa el último día de ese mes. */
function addMonths(base: Date, months: number): Date {
  const day = base.getDate();
  const r = new Date(base.getFullYear(), base.getMonth() + months, 1, base.getHours(), base.getMinutes(), 0, 0);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
}

function nextOf(rule: RepeatRule, first: Date, current: Date, index: number): Date {
  const d = new Date(current);
  switch (rule) {
    case "diaria": d.setDate(d.getDate() + 1); return d;
    case "habiles": {
      do { d.setDate(d.getDate() + 1); } while (!isBusinessDayCR(isoOf(d)));
      return d;
    }
    case "semanal": d.setDate(d.getDate() + 7); return d;
    case "quincenal": d.setDate(d.getDate() + 14); return d;
    case "mensual": return addMonths(first, index);
    case "anual": return addMonths(first, index * 12);
  }
}

export type Expansion = { dates: Date[]; truncated: boolean };

/**
 * Fechas de inicio de la serie, la primera incluida. Termina por cantidad (`count`) o por fecha (`until`,
 * AAAA-MM-DD, inclusive); lo que ocurra primero, sin pasar de MAX_OCCURRENCES ni de MAX_SPAN_YEARS años.
 * `truncated` avisa si se cortó por esos topes y no por lo que pidió la persona.
 */
export function expandSeries(start: Date, rule: RepeatRule, opts: { count?: number | null; until?: string | null }): Expansion {
  if (Number.isNaN(start.getTime())) return { dates: [], truncated: false };
  const wanted = opts.count && opts.count > 0 ? Math.floor(opts.count) : null;
  const hardEnd = new Date(start.getFullYear() + MAX_SPAN_YEARS, start.getMonth(), start.getDate(), 23, 59, 59);
  const untilEnd = opts.until && /^\d{4}-\d{2}-\d{2}$/.test(opts.until) ? new Date(`${opts.until}T23:59:59`) : null;
  const limit = Math.min(wanted ?? MAX_OCCURRENCES, MAX_OCCURRENCES);
  const dates: Date[] = [new Date(start)];
  let truncated = false;
  let cur = new Date(start);
  for (let i = 1; dates.length < limit && i < 5000; i++) {
    cur = nextOf(rule, start, cur, i);
    if (cur > hardEnd) { truncated = !untilEnd || untilEnd > hardEnd; break; }
    if (untilEnd && cur > untilEnd) break;
    dates.push(new Date(cur));
  }
  if (!truncated && dates.length >= limit && wanted === null && !untilEnd) truncated = true;
  if (!truncated && wanted !== null && wanted > MAX_OCCURRENCES && dates.length >= MAX_OCCURRENCES) truncated = true;
  if (!truncated && untilEnd && dates.length >= MAX_OCCURRENCES) {
    const next = nextOf(rule, start, dates[dates.length - 1], dates.length);
    if (next <= untilEnd && next <= hardEnd) truncated = true;
  }
  return { dates, truncated };
}

export function repeatSummary(rule: RepeatRule, n: number): string {
  return `${REPEAT_RULES[rule]} · ${n} ${n === 1 ? "evento" : "eventos"}`;
}
