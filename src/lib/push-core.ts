/**
 * Avisos al teléfono (Web Push): qué avisar y cuándo. Funciones puras, sin base de datos.
 *  - un plazo que vence hoy o está vencido (una vez por plazo),
 *  - una audiencia o reunión que empieza dentro de la próxima hora (una vez por evento),
 *  - una mención nueva en una nota (una vez por mención).
 * Los avisos solo llevan un título y una línea: nunca el contenido de un expediente.
 */
export type PushKind = "plazo" | "evento" | "mencion" | "cita" | "acceso";

export type PushEvent = { id: number; kind: "audiencia" | "plazo" | "reunion" | "tarea"; title: string; startsAt: Date; completed: boolean; allDay?: boolean };

export const SOON_MINUTES = 60;
/** No se avisa de nada antes de esta hora local (no despertar a nadie) ni después de las 21:00. */
export const QUIET_BEFORE_HOUR = 7;
export const QUIET_AFTER_HOUR = 21;

export type QuietHours = { before: number; after: number } | null;

/** «7-21» (por defecto): sin avisos antes de las 7 ni desde las 21. «off» los permite a toda hora. */
export function parseQuietHours(raw: string | undefined): QuietHours {
  const t = (raw ?? "").trim().toLowerCase();
  if (t === "off") return null;
  const m = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(t);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a >= 0 && a <= 23 && b >= 1 && b <= 24 && a < b) return { before: a, after: b };
  }
  return { before: QUIET_BEFORE_HOUR, after: QUIET_AFTER_HOUR };
}

export function isQuietHour(localHour: number, quiet: QuietHours = { before: QUIET_BEFORE_HOUR, after: QUIET_AFTER_HOUR }): boolean {
  return quiet !== null && (localHour < quiet.before || localHour >= quiet.after);
}

/** ¿El mismo día (calendario local)? */
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export type PushDue = { kind: PushKind; refId: number; title: string; body: string; url: string };

/** Qué eventos de una persona merecen aviso ahora. `now` y las fechas en la hora del despacho. */
export function dueEventPushes(events: PushEvent[], now: Date, quiet?: QuietHours): PushDue[] {
  if (isQuietHour(now.getHours(), quiet)) return [];
  const out: PushDue[] = [];
  for (const e of events) {
    if (e.completed) continue;
    if (e.kind === "plazo" || e.kind === "tarea") {
      const late = e.startsAt.getTime() < now.getTime() && !sameDay(e.startsAt, now);
      if (sameDay(e.startsAt, now) || late) {
        out.push({
          kind: "plazo",
          refId: e.id,
          title: late ? (e.kind === "plazo" ? "Plazo vencido" : "Tarea atrasada") : e.kind === "plazo" ? "Hoy vence un plazo" : "Tarea para hoy",
          body: e.title.slice(0, 120),
          url: "/semana",
        });
      }
      continue;
    }
    const minutes = (e.startsAt.getTime() - now.getTime()) / 60_000;
    if (minutes >= 0 && minutes <= SOON_MINUTES) {
      out.push({
        kind: "evento",
        refId: e.id,
        title: e.kind === "audiencia" ? `Audiencia en ${Math.max(1, Math.round(minutes))} min` : `Reunión en ${Math.max(1, Math.round(minutes))} min`,
        body: e.title.slice(0, 120),
        url: "/agenda",
      });
    }
  }
  return out;
}

export type PushPayload = { title: string; body: string; url: string; tag: string };

export function pushPayload(d: PushDue): PushPayload {
  // Solo rutas internas: el aviso nunca abre otra dirección.
  const url = d.url.startsWith("/") && !d.url.startsWith("//") ? d.url : "/";
  return { title: d.title.slice(0, 80), body: d.body.slice(0, 140), url, tag: `${d.kind}-${d.refId}` };
}

/** Los puntos finales de Web Push son siempre https de un servicio de empuje: se rechaza cualquier otra cosa. */
export function isValidEndpoint(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 2000) return false;
  try {
    const x = new URL(u);
    return x.protocol === "https:" && !x.username && !x.password && x.hostname.includes(".") && !/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(x.hostname);
  } catch {
    return false;
  }
}

export const isBase64Url = (s: unknown, max = 200): s is string => typeof s === "string" && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+={0,2}$/.test(s);
