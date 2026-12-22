/**
 * Facturas recurrentes (iguala mensual): reglas puras para saber si toca generar el borrador del mes.
 * El día del mes se acota a 1–28 para que exista en todos los meses.
 */
export const MAX_DAY_OF_MONTH = 28;

export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function clampDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(MAX_DAY_OF_MONTH, Math.max(1, Math.trunc(day)));
}

/**
 * ¿Toca generar el borrador de este mes? Sí si la regla está activa, ya llegó su día y todavía no se
 * generó este mes (`lastMonth` es el mes «AAAA-MM» del último borrador). Si el cron estuvo apagado y se
 * perdió un mes, solo se genera el actual: nunca se acumulan borradores atrasados.
 */
export function isDue(rule: { active: boolean; dayOfMonth: number; lastMonth: string | null }, todayISO: string): boolean {
  if (!rule.active) return false;
  const day = Number(todayISO.slice(8, 10));
  if (day < clampDay(rule.dayOfMonth)) return false;
  return rule.lastMonth !== monthOf(todayISO);
}

/** Texto de la línea de factura con el mes en palabras: «Iguala mensual — diciembre de 2026». */
export function lineDescription(description: string, todayISO: string): string {
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const m = months[Number(todayISO.slice(5, 7)) - 1] ?? "";
  return `${description.trim()} — ${m} de ${todayISO.slice(0, 4)}`;
}
