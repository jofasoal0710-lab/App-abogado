/**
 * Calendario del equipo: semana lunes–domingo y detección de choques. Un choque es que la misma persona
 * tenga dos citas (audiencia o reunión) que se solapan. Sin hora de fin se supone 1 hora.
 */
import { isSaneISODate } from "./date-limits";

export const DEFAULT_MINUTES = 60;

export function mondayOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  d.setDate(d.getDate() - dow);
  return localISO(d);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localISO(d);
}

function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type CalEvent = { id: number; startsAt: Date; endsAt: Date | null; assignedId: number | null };

const endOf = (e: CalEvent) => (e.endsAt && e.endsAt > e.startsAt ? e.endsAt.getTime() : e.startsAt.getTime() + DEFAULT_MINUTES * 60_000);

/** Ids de los eventos que chocan con otro de la misma persona. Los que no tienen responsable no chocan. */
export function conflictIds(list: CalEvent[]): Set<number> {
  const out = new Set<number>();
  const byUser = new Map<number, CalEvent[]>();
  for (const e of list) {
    if (e.assignedId == null) continue;
    const arr = byUser.get(e.assignedId) ?? [];
    arr.push(e);
    byUser.set(e.assignedId, arr);
  }
  for (const arr of byUser.values()) {
    arr.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        if (arr[j].startsAt.getTime() >= endOf(arr[i])) break;
        out.add(arr[i].id);
        out.add(arr[j].id);
      }
    }
  }
  return out;
}

/** Parámetro `semana`: una fecha real AAAA-MM-DD entre 1900 y 2100 (se lleva a su lunes); si no, la semana de hoy. */
export function weekStartFrom(param: string | undefined, today: string): string {
  return mondayOf(isSaneISODate(param) ? param : today);
}

/** Parámetro `mes`: AAAA-MM entre 1900 y 2100; si no, el mes de hoy. */
export function monthFrom(param: string | undefined, today: string): string {
  return isSaneISODate(`${param}-01`) ? param! : today.slice(0, 7);
}
