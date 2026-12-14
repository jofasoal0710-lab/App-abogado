import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { events, users } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requirePermission } from "@/lib/auth";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";

export const metadata: Metadata = { title: "Carga de trabajo" };

type Row = { id: number | null; name: string; overdue: number; tw: Record<string, number>; nw: Record<string, number>; twTotal: number; nwTotal: number };
const KINDS = [
  ["plazo", "Plazos"],
  ["audiencia", "Audiencias"],
  ["tarea", "Tareas"],
  ["reunion", "Reuniones"],
] as const;

function localDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Lo pendiente de cada persona esta semana y la próxima, para repartir antes de que algo venza. */
export default async function WorkloadPage() {
  const viewer = await requirePermission("equipo.gestionar");
  const today = todayISO();
  const dow = (localDate(today).getDay() + 6) % 7; // lunes = 0
  const monday = addDaysISO(today, -dow);
  const nextMonday = addDaysISO(monday, 7);
  const afterNext = addDaysISO(monday, 14);
  const [weekStart, weekEnd, end] = [localDate(monday), localDate(nextMonday), localDate(afterNext)];

  const rows = await db
    .select({
      assignedId: events.assignedId,
      kind: events.kind,
      overdue: sql<number>`count(*) filter (where ${events.startsAt} < now())::int`,
      thisWeek: sql<number>`count(*) filter (where ${events.startsAt} >= now() and ${events.startsAt} < ${weekEnd.toISOString()}::timestamptz)::int`,
      nextWeek: sql<number>`count(*) filter (where ${events.startsAt} >= ${weekEnd.toISOString()}::timestamptz)::int`,
    })
    .from(events)
    .where(and(eq(events.completed, false), lt(events.startsAt, end), matterAccessSql(viewer, events.matterId, { orNone: true })))
    .groupBy(events.assignedId, events.kind);

  const people = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name));
  const byId = new Map<number | null, Row>();
  const blank = (id: number | null, name: string): Row => ({ id, name, overdue: 0, tw: {}, nw: {}, twTotal: 0, nwTotal: 0 });
  for (const p of people) byId.set(p.id, blank(p.id, p.name));
  for (const r of rows) {
    let row = byId.get(r.assignedId);
    if (!row) {
      row = blank(r.assignedId, r.assignedId === null ? "Sin asignar" : "Usuario inactivo");
      byId.set(r.assignedId, row);
    }
    row.overdue += r.overdue;
    row.tw[r.kind] = (row.tw[r.kind] ?? 0) + r.thisWeek;
    row.nw[r.kind] = (row.nw[r.kind] ?? 0) + r.nextWeek;
    row.twTotal += r.thisWeek;
    row.nwTotal += r.nextWeek;
  }
  const list = [...byId.values()].filter((r) => r.id !== null || r.overdue + r.twTotal + r.nwTotal > 0);
  const max = Math.max(1, ...list.map((r) => Math.max(r.twTotal + r.overdue, r.nwTotal)));
  const avg = list.filter((r) => r.id !== null).reduce((s, r) => s + r.twTotal + r.overdue, 0) / Math.max(1, list.filter((r) => r.id !== null).length);

  const breakdown = (counts: Record<string, number>) =>
    KINDS.filter(([k]) => counts[k])
      .map(([k, l]) => `${counts[k]} ${l.toLowerCase()}`)
      .join(" · ") || "—";

  return (
    <>
      <PageHeader
        title="Carga de trabajo"
        subtitle={`Esta semana: ${formatDate(weekStart)} al ${formatDate(addDaysISO(monday, 6))} · Próxima: ${formatDate(weekEnd)} al ${formatDate(addDaysISO(nextMonday, 6))}`}
        actions={<Link href="/equipo" className="btn-secondary">Equipo</Link>}
      />
      <p className="mb-4 text-sm text-ink-600">
        Plazos, audiencias, tareas y reuniones sin completar, por persona asignada. Para repartir, abre la agenda de la persona y cambia el responsable del evento.
      </p>
      <div tabIndex={0} className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">Carga de trabajo por persona</caption>
          <thead>
            <tr className="border-b border-ink-100 text-left text-xs text-ink-500">
              <th className="px-4 py-2 font-medium">Persona</th>
              <th className="px-4 py-2 font-medium">Vencidos</th>
              <th className="px-4 py-2 font-medium">Esta semana</th>
              <th className="px-4 py-2 font-medium">Próxima semana</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => {
              const heavy = r.id !== null && r.twTotal + r.overdue > Math.max(3, avg * 1.5);
              return (
                <tr key={r.id ?? "none"} className="border-b border-ink-100 last:border-0" data-testid="carga-fila">
                  <td className="px-4 py-3 align-top">
                    {r.id ? (
                      <Link href={`/agenda?vista=semana&responsable=${r.id}`} className="link font-medium">{r.name}</Link>
                    ) : (
                      <span className="font-medium text-ink-700">{r.name}</span>
                    )}
                    {heavy && <span className="badge-amber ml-2">Sobrecargado</span>}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {r.overdue > 0 ? <span className="font-semibold text-red-700">{r.overdue}</span> : <span className="text-ink-400">0</span>}
                  </td>
                  {([["tw", r.twTotal + r.overdue, r.twTotal], ["nw", r.nwTotal, r.nwTotal]] as const).map(([key, bar, n]) => (
                    <td key={key} className="px-4 py-3 align-top">
                      <div className="flex items-center gap-2">
                        <span className="w-6 text-right font-semibold tabular-nums text-ink-900">{n}</span>
                        <span aria-hidden className="h-2 flex-1 rounded-full bg-ink-100">
                          <span className="block h-2 rounded-full bg-brand-600" style={{ width: `${Math.round((bar / max) * 100)}%` }} />
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-500">{breakdown(key === "tw" ? r.tw : r.nw)}</p>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
