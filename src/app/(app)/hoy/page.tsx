import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, lt, ne, sql } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, events, matters } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";
import { waPhone } from "@/lib/video-sched";
import { CompleteButton } from "../agenda/complete-control";

export const metadata: Metadata = { title: "Hoy" };

const KIND: Record<string, { label: string; cls: string }> = {
  plazo: { label: "Plazo", cls: "badge-amber" },
  audiencia: { label: "Audiencia", cls: "badge-violet" },
  reunion: { label: "Reunión", cls: "badge-blue" },
  tarea: { label: "Tarea", cls: "badge-gray" },
};
const hhmm = (d: Date) => d.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ");

/** Lo de hoy, pensado para el teléfono: una tarjeta por cosa, con los botones grandes que se usan de verdad. */
export default async function TodayPage() {
  const user = await requireUser();
  const today = todayISO();
  const startToday = new Date(`${today}T00:00:00`);
  const endToday = new Date(`${addDaysISO(today, 1)}T00:00:00`);
  const base = and(eq(events.assignedId, user.id), eq(events.completed, false), matterAccessSql(user, events.matterId, { orNone: true }));
  const cols = {
    id: events.id,
    title: events.title,
    kind: events.kind,
    startsAt: events.startsAt,
    location: events.location,
    matterId: events.matterId,
    number: matters.number,
    clientName: clients.name,
    clientPhone: clients.phone,
    roomId: sql<number | null>`(select vr.id from video_rooms vr where vr.event_id = ${events.id} and vr.status = 'abierta' order by vr.id desc limit 1)`,
  };
  const q = () => db.select(cols).from(events).leftJoin(matters, eq(matters.id, events.matterId)).leftJoin(clients, eq(clients.id, matters.clientId));
  const [late, todayRows] = await Promise.all([
    q().where(and(base, lt(events.startsAt, startToday), ne(events.kind, "tarea"))).orderBy(asc(events.startsAt)).limit(20),
    q().where(and(base, sql`${events.startsAt} >= ${startToday} and ${events.startsAt} < ${endToday}`)).orderBy(asc(events.startsAt)).limit(60),
  ]);
  const lateTasks = await q().where(and(base, lt(events.startsAt, startToday), eq(events.kind, "tarea"))).orderBy(asc(events.startsAt)).limit(20);
  const overdue = [...late, ...lateTasks];
  const count = (k: string) => todayRows.filter((e) => e.kind === k).length;
  const nothing = overdue.length === 0 && todayRows.length === 0;

  const card = (e: (typeof todayRows)[number], isLate = false) => {
    const digits = (e.clientPhone ?? "").replace(/[^\d+]/g, "");
    const canCall = digits.replace(/\D/g, "").length >= 7;
    const wa = e.clientPhone ? waPhone(e.clientPhone) : null;
    return (
      <li key={e.id} className="card p-4" data-testid="hoy-item">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-600">
          <span className={KIND[e.kind]?.cls ?? "badge-gray"}>{KIND[e.kind]?.label ?? e.kind}</span>
          {isLate ? <span className="font-medium text-red-800">venció {formatDate(e.startsAt)}</span> : <span className="font-medium text-ink-900">{hhmm(e.startsAt)}</span>}
          {e.number && <span className="whitespace-nowrap">{e.number}</span>}
        </div>
        <p className="mt-1 break-words text-base font-semibold text-ink-900">{e.title}</p>
        {(e.clientName || e.location) && (
          <p className="mt-0.5 text-sm text-ink-600">{[e.clientName, e.location].filter(Boolean).join(" · ")}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <CompleteButton id={e.id} matterId={e.matterId} title={e.title} />
          {e.roomId && (
            <a href={`/video/${e.roomId}`} className="btn-secondary min-h-12 flex-1 px-4" data-testid="hoy-sala">Entrar a la sala</a>
          )}
          {e.kind === "audiencia" && (
            <Link href={`/agenda/${e.id}/hoja`} className="btn-secondary min-h-12 flex-1 px-4" data-testid="hoy-hoja">Hoja de audiencia</Link>
          )}
        </div>
        {(e.matterId || canCall) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {e.matterId && <Link href={`/expedientes/${e.matterId}`} className="btn-secondary min-h-12 flex-1 px-4" data-testid="hoy-expediente">Abrir expediente</Link>}
            {canCall && <a href={`tel:${digits}`} className="btn-secondary min-h-12 flex-1 px-4" data-testid="hoy-llamar" aria-label={`Llamar a ${e.clientName ?? "el cliente"}`}>Llamar</a>}
            {canCall && wa && (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-12 flex-1 px-4" data-testid="hoy-whatsapp" aria-label={`Escribir por WhatsApp a ${e.clientName ?? "el cliente"}`}>WhatsApp</a>
            )}
          </div>
        )}
      </li>
    );
  };

  const summary = [
    count("audiencia") ? `${count("audiencia")} ${count("audiencia") === 1 ? "audiencia" : "audiencias"}` : null,
    count("plazo") ? `${count("plazo")} ${count("plazo") === 1 ? "plazo" : "plazos"}` : null,
    count("reunion") ? `${count("reunion")} ${count("reunion") === 1 ? "reunión" : "reuniones"}` : null,
    count("tarea") ? `${count("tarea")} ${count("tarea") === 1 ? "tarea" : "tareas"}` : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Hoy"
        subtitle={nothing ? "Nada asignado para hoy." : [overdue.length ? `${overdue.length} atrasado${overdue.length === 1 ? "" : "s"}` : null, ...summary].filter(Boolean).join(" · ")}
        actions={<Link href="/semana" className="btn-secondary btn-sm">Mi semana</Link>}
      />
      {nothing && (
        <div className="card p-6 text-sm text-ink-600" data-testid="hoy-vacio">
          <p className="font-medium text-ink-900">No tienes nada para hoy.</p>
          <p className="mt-1">Los plazos, audiencias, reuniones y tareas asignados a ti aparecen aquí. Para lo que viene, mira <Link href="/semana" className="link">Mi semana</Link>.</p>
        </div>
      )}
      {overdue.length > 0 && (
        <section className="mb-5" aria-labelledby="hoy-atrasado" data-testid="hoy-atrasado">
          <h2 id="hoy-atrasado" className="mb-2 text-sm font-semibold text-red-800">Atrasado ({overdue.length})</h2>
          <ul className="space-y-3">{overdue.map((e) => card(e, true))}</ul>
        </section>
      )}
      {todayRows.length > 0 && (
        <section aria-labelledby="hoy-lista">
          <h2 id="hoy-lista" className="mb-2 text-sm font-semibold text-ink-900">Para hoy ({todayRows.length})</h2>
          <ul className="space-y-3">{todayRows.map((e) => card(e))}</ul>
        </section>
      )}
    </div>
  );
}
