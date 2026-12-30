import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { events, matters } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { addDaysISO, formatDate, relativeDays, todayISO } from "@/lib/dates";
import { CompleteControl, PostponeButton } from "../agenda/complete-control";

export const metadata: Metadata = { title: "Mi semana" };

const KIND: Record<string, { label: string; cls: string }> = {
  plazo: { label: "Plazo", cls: "badge-amber" },
  audiencia: { label: "Audiencia", cls: "badge-violet" },
  reunion: { label: "Reunión", cls: "badge-blue" },
  tarea: { label: "Tarea", cls: "badge-gray" },
};
const hhmm = (d: Date) => d.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ");
const dayName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" });

/** Todo lo mío de los próximos 7 días en una sola pantalla, por día, con «Hecho» y «Mañana» en cada línea. */
export default async function WeekPage() {
  const user = await requireUser();
  const today = todayISO();
  const startToday = new Date(`${today}T00:00:00`);
  const end = new Date(`${addDaysISO(today, 7)}T00:00:00`);
  const base = and(eq(events.assignedId, user.id), eq(events.completed, false), matterAccessSql(user, events.matterId, { orNone: true }));
  const cols = { id: events.id, title: events.title, kind: events.kind, startsAt: events.startsAt, matterId: events.matterId, number: matters.number, location: events.location };
  const [late, soon] = await Promise.all([
    db.select(cols).from(events).leftJoin(matters, eq(matters.id, events.matterId)).where(and(base, lt(events.startsAt, startToday))).orderBy(asc(events.startsAt)).limit(30),
    db.select(cols).from(events).leftJoin(matters, eq(matters.id, events.matterId)).where(and(base, gte(events.startsAt, startToday), lt(events.startsAt, end))).orderBy(asc(events.startsAt)).limit(200),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i));
  const byDay = new Map(days.map((d) => [d, [] as typeof soon]));
  for (const e of soon) byDay.get(todayISO(e.startsAt))?.push(e);
  const nothing = late.length === 0 && soon.length === 0;

  const row = (e: (typeof soon)[number]) => (
    <li key={e.id} className="flex items-start gap-3 px-4 py-3 text-sm" data-testid="semana-item">
      <CompleteControl id={e.id} completed={false} matterId={e.matterId} title={e.title} />
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-ink-900">{e.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-600">
          <span className={KIND[e.kind]?.cls ?? "badge-gray"}>{KIND[e.kind]?.label ?? e.kind}</span>
          <span>{hhmm(e.startsAt)}</span>
          {e.matterId && e.number && <Link href={`/expedientes/${e.matterId}`} className="link whitespace-nowrap">{e.number}</Link>}
          {e.location && <span>{e.location}</span>}
        </p>
      </div>
      {(e.kind === "tarea" || e.kind === "reunion") && <PostponeButton id={e.id} title={e.title} />}
    </li>
  );

  return (
    <div>
      <PageHeader title="Mi semana" subtitle="Lo tuyo de hoy y de los próximos 7 días, en un solo lugar." actions={<Link href="/agenda" className="btn-secondary btn-sm">Control de plazos</Link>} />
      {nothing && (
        <div className="card mb-4 p-6 text-sm text-ink-600" data-testid="semana-vacia">
          <p className="font-medium text-ink-900">No tienes nada pendiente esta semana.</p>
          <p className="mt-1">Los plazos, audiencias, citas y tareas asignados a ti aparecen aquí.</p>
        </div>
      )}
      {late.length > 0 && (
        <section className="card mb-4 border-red-200" aria-labelledby="sem-atrasado" data-testid="semana-atrasado">
          <h2 id="sem-atrasado" className="border-b border-ink-100 px-4 py-2 text-sm font-semibold text-red-800">Atrasado ({late.length})</h2>
          <ul className="divide-y divide-ink-100">
            {late.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-4 py-3 text-sm" data-testid="semana-item">
                <CompleteControl id={e.id} completed={false} matterId={e.matterId} title={e.title} />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium text-ink-900">{e.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-600">
                    <span className={KIND[e.kind]?.cls ?? "badge-gray"}>{KIND[e.kind]?.label ?? e.kind}</span>
                    <span className="text-red-800">venció {formatDate(e.startsAt)}</span>
                    {e.matterId && e.number && <Link href={`/expedientes/${e.matterId}`} className="link whitespace-nowrap">{e.number}</Link>}
                  </p>
                </div>
                {(e.kind === "tarea" || e.kind === "reunion") && <PostponeButton id={e.id} title={e.title} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(nothing ? [] : days).map((d, i) => {
        const list = byDay.get(d) ?? [];
        if (list.length === 0 && i > 0) return null;
        return (
          <section key={d} className="card mb-4" aria-labelledby={`sem-${d}`} data-testid="semana-dia">
            <h2 id={`sem-${d}`} className="flex items-baseline justify-between border-b border-ink-100 px-4 py-2 text-sm font-semibold text-ink-900">
              <span className="block first-letter:uppercase">{dayName(d)}</span>
              <span className="text-xs font-normal normal-case text-ink-500">{relativeDays(i)}</span>
            </h2>
            {list.length === 0 ? <p className="px-4 py-3 text-sm text-ink-500">Nada para hoy.</p> : <ul className="divide-y divide-ink-100">{list.map(row)}</ul>}
          </section>
        );
      })}
    </div>
  );
}
