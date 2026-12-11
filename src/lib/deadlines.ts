/**
 * Semáforo de plazos: qué tan urgente es un evento según los días que faltan.
 *  vencido · hoy · pronto (1–2 días) · semana (3–7) · luego (más de 7) · hecho (completado)
 *  · pasado (una audiencia o reunión que ya se celebró: no «vence», así que no va en rojo)
 *
 * El rojo se reserva para lo que exige actuar: plazos y tareas vencidos o que vencen hoy.
 */
import { businessDaysUntil } from "./cr-holidays";

export type Urgency = "vencido" | "hoy" | "pronto" | "semana" | "luego" | "hecho" | "pasado";

export const URGENCY: Record<Urgency, { label: string; bar: string; badge: string; dot: string }> = {
  vencido: { label: "Vencido", bar: "bg-red-600", badge: "badge-red", dot: "bg-red-600" },
  hoy: { label: "Hoy", bar: "bg-red-500", badge: "badge-red", dot: "bg-red-500" },
  pronto: { label: "Mañana o pasado", bar: "bg-orange-500", badge: "badge-amber", dot: "bg-orange-500" },
  semana: { label: "Esta semana", bar: "bg-amber-400", badge: "badge-amber", dot: "bg-amber-400" },
  luego: { label: "Más adelante", bar: "bg-emerald-500", badge: "badge-green", dot: "bg-emerald-500" },
  hecho: { label: "Completado", bar: "bg-ink-300", badge: "badge-gray", dot: "bg-ink-300" },
  pasado: { label: "Ya pasó", bar: "bg-ink-300", badge: "badge-gray", dot: "bg-ink-300" },
};

/** Solo los plazos y las tareas «vencen»; audiencias y reuniones pasadas simplemente ocurrieron. */
export const EXPIRING_KINDS = ["plazo", "tarea"] as const;
const expires = (kind?: string) => !kind || (EXPIRING_KINDS as readonly string[]).includes(kind);

export function urgencyOf(days: number, completed: boolean, kind?: string): Urgency {
  if (completed) return "hecho";
  if (days < 0) return expires(kind) ? "vencido" : "pasado";
  if (days === 0) return "hoy";
  if (days <= 2) return "pronto";
  if (days <= 7) return "semana";
  return "luego";
}

/** «Vence hoy», «vence mañana», «faltan 3 días hábiles (5 naturales)», «venció hace 2 días». */
export function countdown(dateISO: string, todayISO: string, days: number, completed: boolean, kind?: string): string {
  if (completed) return "completado";
  if (days < 0 && !expires(kind)) return days === -1 ? "fue ayer" : `fue hace ${-days} días`;
  if (days < 0) return days === -1 ? "venció ayer" : `venció hace ${-days} días`;
  if (days === 0) return "vence hoy";
  if (days === 1) return "vence mañana";
  const hab = businessDaysUntil(todayISO, dateISO);
  return hab === days ? `faltan ${days} días` : `faltan ${hab} ${hab === 1 ? "día hábil" : "días hábiles"} (${days} naturales)`;
}

/**
 * «Posponer»: solo tareas y reuniones. Los plazos legales y las audiencias no se mueven (los fija la ley
 * o el despacho judicial); para eso está editar el evento.
 */
export const POSTPONABLE_KINDS = ["tarea", "reunion"] as const;
export function postponeTarget(kind: string, startsAt: Date, endsAt: Date | null, days = 1): { startsAt: Date; endsAt: Date | null } | null {
  if (!(POSTPONABLE_KINDS as readonly string[]).includes(kind) || !Number.isInteger(days) || days < 1 || days > 30) return null;
  const shift = (d: Date) => {
    const n = new Date(d);
    n.setDate(n.getDate() + days); // misma hora local, aunque cambie el horario de verano
    return n;
  };
  return { startsAt: shift(startsAt), endsAt: endsAt ? shift(endsAt) : null };
}
