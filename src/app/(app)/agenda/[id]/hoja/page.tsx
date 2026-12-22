import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm, PrintButton, SubmitButton } from "@/components/form";
import { db } from "@/db";
import { clients, events, matterCitations, matterNotes, matterNotifications, matters, users, writings } from "@/db/schema";
import { canAccessEvent } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { formatDate, formatDateTime } from "@/lib/dates";
import { HEARING_MODES } from "@/lib/hearings";
import { areaLabels, matterStatusLabels } from "@/lib/labels";
import { buildTimeline, dayToDate, type TimelineItem } from "@/lib/matter-timeline";
import { getNotificationKind } from "@/lib/notification-deadlines";
import { saveHearingNotesAction } from "./actions";
import { SaveOffline } from "./save-offline";
import { buildHearingReminder, whatsappLink } from "@/lib/client-message";
import { MessageEditor } from "../../../expedientes/[id]/mensaje/message-editor";

export const metadata: Metadata = { title: "Hoja de audiencia" };

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** Hoja de audiencia: lo que hace falta tener a mano en el juzgado, imprimible o para ver en el teléfono. */
export default async function HearingSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || !(await canAccessEvent(user, id))) notFound();
  const [ev] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!ev) notFound();
  const [m] = ev.matterId
    ? await db
        .select({ id: matters.id, number: matters.number, title: matters.title, area: matters.area, status: matters.status, court: matters.court, courtCaseNumber: matters.courtCaseNumber, opposingParty: matters.opposingParty, client: clients.name, clientPhone: clients.phone, clientEmail: clients.email, responsible: users.name })
        .from(matters)
        .innerJoin(clients, eq(clients.id, matters.clientId))
        .leftJoin(users, eq(users.id, matters.responsibleId))
        .where(eq(matters.id, ev.matterId))
        .limit(1)
    : [];

  const [deadlines, cites, notes, notifs, ws] = m
    ? await Promise.all([
        db.select({ id: events.id, title: events.title, kind: events.kind, at: events.startsAt }).from(events).where(and(eq(events.matterId, m.id), eq(events.completed, false))).orderBy(asc(events.startsAt)).limit(12),
        db.select().from(matterCitations).where(eq(matterCitations.matterId, m.id)).orderBy(asc(matterCitations.createdAt)).limit(30),
        db.select({ body: matterNotes.body, at: matterNotes.createdAt }).from(matterNotes).where(eq(matterNotes.matterId, m.id)).orderBy(desc(matterNotes.createdAt)).limit(5),
        db.select().from(matterNotifications).where(eq(matterNotifications.matterId, m.id)).orderBy(desc(matterNotifications.notifiedOn)).limit(5),
        db.select({ title: writings.title, at: writings.createdAt }).from(writings).where(eq(writings.matterId, m.id)).orderBy(desc(writings.createdAt)).limit(5),
      ])
    : [[], [], [], [], []];
  const movements: TimelineItem[] = buildTimeline([
    ...notes.map((n) => ({ kind: "nota" as const, at: n.at, title: "Nota", detail: clip(n.body) })),
    ...notifs.map((n) => ({ kind: "notificacion" as const, at: dayToDate(n.notifiedOn), title: `Notificación: ${getNotificationKind(n.kind)?.label ?? n.kind}`, detail: n.detail })),
    ...ws.map((w) => ({ kind: "escrito" as const, at: w.at, title: `Escrito: ${w.title}` })),
  ], { limit: 6 }).items;
  const others = deadlines.filter((d) => d.id !== ev.id);

  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={m ? `/expedientes/${m.id}?tab=agenda` : "/agenda"} className="btn-ghost btn-sm">
          ← Volver
        </Link>
        <SaveOffline eventId={ev.id} />
        <PrintButton />
      </div>

      <header className="card card-pad">
        <p className="text-xs uppercase tracking-wide text-ink-500">{config.firmName} · Hoja de audiencia</p>
        <h1 className="mt-1 font-serif text-2xl font-semibold">{ev.hearingType ?? ev.title}</h1>
        <p className="mt-1 text-base font-medium">{formatDateTime(ev.startsAt)}</p>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {ev.location && <Row label="Lugar" value={ev.location} />}
          {ev.hearingMode && <Row label="Modalidad" value={HEARING_MODES[ev.hearingMode as keyof typeof HEARING_MODES] ?? ev.hearingMode} />}
          {ev.meetingUrl && <Row label="Sala virtual" value={<a className="link break-all" href={ev.meetingUrl} target="_blank" rel="noopener noreferrer">{ev.meetingUrl}</a>} />}
          {ev.notes && <Row label="Indicaciones" value={ev.notes} />}
        </dl>
      </header>

      {m && (
        <section className="card card-pad" aria-labelledby="caso">
          <h2 id="caso" className="font-semibold">El caso</h2>
          <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Row label="Expediente" value={<Link className="link" href={`/expedientes/${m.id}`}>{m.number} · {m.title}</Link>} />
            <Row label="Materia y estado" value={`${areaLabels[m.area]} · ${matterStatusLabels[m.status]}`} />
            <Row label="Juzgado" value={m.court ?? "—"} />
            <Row label="Número de proceso" value={m.courtCaseNumber ?? "—"} />
            <Row label="Cliente" value={`${m.client}${m.clientPhone ? ` · ${m.clientPhone}` : ""}`} />
            <Row label="Contraparte" value={m.opposingParty ?? "—"} />
            <Row label="Responsable" value={m.responsible ?? "—"} />
          </dl>
        </section>
      )}

      {m && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="card card-pad" aria-labelledby="movs">
            <h2 id="movs" className="font-semibold">Últimos movimientos</h2>
            {movements.length === 0 ? (
              <p className="mt-2 text-sm text-ink-600">Sin notas, notificaciones ni escritos.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {movements.map((x, i) => (
                  <li key={i}>
                    <span className="text-xs tabular-nums text-ink-500">{formatDate(x.at)}</span> · {x.title}
                    {x.detail && <span className="block whitespace-pre-line text-xs text-ink-600">{x.detail}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card card-pad" aria-labelledby="plazos">
            <h2 id="plazos" className="font-semibold">Plazos y pendientes abiertos</h2>
            {others.length === 0 ? (
              <p className="mt-2 text-sm text-ink-600">No hay otros pendientes.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {others.map((d) => (
                  <li key={d.id}>
                    <span className="tabular-nums text-ink-600">{formatDate(d.at)}</span> · {d.title}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {m && (
        <section className="card card-pad" aria-labelledby="normas">
          <h2 id="normas" className="font-semibold">Normas citadas en el expediente</h2>
          {cites.length === 0 ? (
            <p className="mt-2 text-sm text-ink-600">
              Ninguna todavía. <Link className="link no-print" href={`/expedientes/${m.id}?tab=normativa`}>Agregar normas</Link>
            </p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {cites.map((c) => (
                <li key={c.id}>
                  <strong>{c.normName}</strong>
                  {c.normNumber ? ` (Ley ${c.normNumber})` : ""}
                  {c.articles ? `: ${c.articles}` : ""}
                  {c.note && <span className="text-ink-600"> — {c.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {m && (
        <section className="no-print space-y-2" id="recordatorio" aria-labelledby="rec">
          <h2 id="rec" className="font-semibold">Recordatorio para el cliente</h2>
          <p className="text-sm text-ink-600">Envíalo el día antes por WhatsApp o correo. Revísalo y agrega lo que deba llevar; la app no lo envía sola.</p>
          <MessageEditor
            initial={buildHearingReminder({
              clientName: m.client,
              hearing: ev.hearingType ?? "audiencia",
              when: formatDateTime(ev.startsAt),
              place: ev.location,
              mode: ev.hearingMode,
              meetingUrl: ev.meetingUrl,
              bring: ["Los documentos originales del caso que tenga en su poder"],
              firmName: config.firmName,
              senderName: user.name,
            })}
            phone={m.clientPhone}
            email={m.clientEmail}
            subject={`Recordatorio: ${ev.hearingType ?? "audiencia"} del ${formatDate(ev.startsAt)}`}
            whatsappBase={whatsappLink(m.clientPhone, "").replace(/\?text=$/, "")}
          />
        </section>
      )}

      <section className="card card-pad" aria-labelledby="apuntes">
        <h2 id="apuntes" className="font-semibold">Apuntes de la audiencia</h2>
        {m ? (
          <ActionForm action={saveHearingNotesAction.bind(null, ev.id)} className="mt-2 space-y-2" resetOnSuccess>
            <label htmlFor="notes" className="sr-only">
              Apuntes de la audiencia
            </label>
            <textarea id="notes" name="notes" rows={8} className="input min-h-40" placeholder="Qué se resolvió, prueba admitida, próximos pasos, fecha de continuación…" />
            <div className="no-print">
              <SubmitButton>Guardar en el expediente</SubmitButton>
            </div>
          </ActionForm>
        ) : (
          <p className="mt-2 text-sm text-ink-600">Este evento no está ligado a un expediente.</p>
        )}
        <div className="mt-3 hidden h-48 rounded border border-dashed border-ink-300 print:block" aria-hidden />
      </section>
      <p className="text-center text-xs text-ink-500" data-testid="hoja-datos-al">Datos al {formatDateTime(new Date())}</p>
    </article>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
