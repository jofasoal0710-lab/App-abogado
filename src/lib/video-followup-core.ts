import { addBusinessDaysCR, isBusinessDayCR } from "./cr-holidays";

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Máximo de tareas que se crean de una sola vez desde una cita. */
export const MAX_FOLLOWUP = 15;

/** Texto de una tarea: sin viñeta, espacios repetidos ni saltos; de 3 a 250 caracteres (si no, null). */
export function cleanTaskLine(raw: string): string | null {
  const s = String(raw ?? "").replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim();
  return s.length >= 3 && s.length <= 250 ? s : null;
}

/** Líneas de las notas de la cita que pueden volverse tareas: una por línea no vacía, sin repetidas. */
export function followupLines(notes: string | null | undefined): string[] {
  const out: string[] = [];
  for (const line of String(notes ?? "").split(/\r?\n/)) {
    const t = cleanTaskLine(line);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= MAX_FOLLOWUP) break;
  }
  return out;
}

/** Fecha límite sugerida: 3 días hábiles después de la cita (con feriados de Costa Rica). */
export function followupDueDefault(from: Date): string {
  return addBusinessDaysCR(isoDate(from), 3);
}

/** Una fecha (AAAA-MM-DD) válida para la tarea: no antes de hoy ni más de un año adelante. */
export function validDueDate(value: string, today: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00`);
  if (Number.isNaN(d.getTime()) || isoDate(d) !== value) return false;
  const t = new Date(`${isoDate(today)}T12:00`).getTime();
  return d.getTime() >= t && d.getTime() <= t + 366 * 86_400_000;
}

/** Fecha y hora sugeridas para la próxima cita: una semana después, a la misma hora, en un día hábil. Formato de «datetime-local». */
export function nextCallDefault(from: Date): string {
  let d = new Date(from.getTime() + 7 * 86_400_000);
  for (let i = 0; i < 10 && !isBusinessDayCR(isoDate(d)); i++) d = new Date(d.getTime() + 86_400_000);
  return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Asunto de la cita de seguimiento. */
export function nextCallTitle(title: string): string {
  const base = String(title ?? "").trim().replace(/^Seguimiento:\s*/i, "") || "Cita en video";
  return `Seguimiento: ${base}`.slice(0, 120);
}
