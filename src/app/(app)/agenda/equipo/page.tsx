import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { events, matters, users } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDate, formatTime, todayISO } from "@/lib/dates";
import { eventKindLabels } from "@/lib/labels";
import { addDays, conflictIds, weekStartFrom } from "@/lib/team-calendar";

export const metadata: Metadata = { title: "Calendario del equipo" };

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const KINDS = ["audiencia", "reunion"] as const;
const dot: Record<string, string> = { audiencia: "bg-violet-500", reunion: "bg-brand-500" };

/** Audiencias y reuniones de toda la semana, de todo el equipo, con los choques de agenda señalados. */
export default async function TeamCalendarPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const start = weekStartFrom(sp.semana, today);
  const end = addDays(start, 7);
  const rows = await db
    .select({
      id: events.id,
      title: events.title,
      kind: events.kind,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      location: events.location,
      assignedId: events.assignedId,
      assignedName: users.name,
      matterId: matters.id,
      matterNumber: matters.number,
    })
    .from(events)
    .leftJoin(matters, eq(matters.id, events.matterId))
    .leftJoin(users, eq(users.id, events.assignedId))
    .where(
      and(
        inArray(events.kind, [...KINDS]),
        eq(events.completed, false),
        gte(events.startsAt, new Date(`${start}T00:00:00`)),
        lt(events.startsAt, new Date(`${end}T00:00:00`)),
        matterAccessSql(user, events.matterId, { orNone: true }),
      ),
    )
    .orderBy(asc(events.startsAt));
  const clashes = conflictIds(rows);
  const dayKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const days = DAYS.map((name, i) => {
    const iso = addDays(start, i);
    return { name, iso, list: rows.filter((r) => dayKeyOf(r.startsAt) === iso) };
  });

  return (
    <>
      <PageHeader
        title="Calendario del equipo"
        subtitle={`Semana del ${formatDate(start)} al ${formatDate(addDays(start, 6))}: audiencias y reuniones de todos.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/agenda/equipo?semana=${addDays(start, -7)}`} className="btn-secondary" data-testid="semana-anterior">← Anterior</Link>
            <Link href="/agenda/equipo" className="btn-secondary">Esta semana</Link>
            <Link href={`/agenda/equipo?semana=${addDays(start, 7)}`} className="btn-secondary" data-testid="semana-siguiente">Siguiente →</Link>
            <Link href="/agenda" className="btn-ghost">Control de plazos</Link>
          </div>
        }
      />
      {clashes.size > 0 && (
        <p role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="aviso-choques">
          Hay {clashes.size} citas que chocan: la misma persona tiene dos al mismo tiempo. Están marcadas «Choca».
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" data-testid="semana-equipo">
        {days.map((d) => (
          <section key={d.iso} className={`card ${d.iso === today ? "ring-2 ring-brand-500" : ""}`} aria-label={`${d.name} ${formatDate(d.iso)}`}>
            <h2 className="border-b border-ink-100 px-4 py-2 text-sm font-semibold text-ink-900">
              {d.name} <span className="font-normal text-ink-600">{formatDate(d.iso)}</span>
            </h2>
            {d.list.length === 0 ? (
              <p className="px-4 py-3 text-sm text-ink-600">Sin citas.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {d.list.map((e) => (
                  <li key={e.id} className="px-4 py-2 text-sm" data-testid="cita-equipo">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dot[e.kind] ?? "bg-ink-400"}`} aria-hidden="true" />
                      <span className="font-medium text-ink-900">{formatTime(e.startsAt)}</span>
                      <span className="text-xs text-ink-600">{eventKindLabels[e.kind]}</span>
                      {clashes.has(e.id) && <span className="badge-amber" data-testid="choca">Choca</span>}
                    </p>
                    <p className="text-ink-900">{e.title}</p>
                    <p className="text-xs text-ink-600">
                      {e.assignedName ?? "Sin responsable"}
                      {e.matterNumber && e.matterId && (
                        <>
                          {" · "}
                          <Link href={`/expedientes/${e.matterId}`} className="link">{e.matterNumber}</Link>
                        </>
                      )}
                      {e.location ? ` · ${e.location}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
