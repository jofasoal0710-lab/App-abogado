import { and, desc, eq, inArray, ne } from "drizzle-orm";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { db } from "@/db";
import { documents, events, invoices, matterNotes, matterNotifications, payments, timeEntries, users, writings } from "@/db/schema";
import { config } from "@/lib/config";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatDuration, formatMoney } from "@/lib/money";
import { getNotificationKind } from "@/lib/notification-deadlines";
import { TIMELINE_KINDS, buildTimeline, dayToDate, groupByMonth, type TimelineItem, type TimelineKind } from "@/lib/matter-timeline";

const EVENT_LABEL: Record<string, string> = { audiencia: "Audiencia", plazo: "Plazo", reunion: "Reunión", tarea: "Tarea" };
const DOT: Record<TimelineKind, string> = {
  nota: "bg-ink-400",
  notificacion: "bg-amber-500",
  plazo: "bg-red-500",
  escrito: "bg-brand-600",
  documento: "bg-sky-500",
  horas: "bg-emerald-500",
  cobro: "bg-violet-500",
};

const clip = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** Todo lo que pasó en el expediente, por fecha. Solo lee lo que ya muestran las demás pestañas. */
export async function TimelineTab({ matterId, base, kind, seesBilling }: { matterId: number; base: string; kind: string | null; seesBilling: boolean }) {
  const [notes, notifs, evs, ws, docs, hours, invs] = await Promise.all([
    db.select({ id: matterNotes.id, body: matterNotes.body, at: matterNotes.createdAt, author: users.name }).from(matterNotes).leftJoin(users, eq(users.id, matterNotes.authorId)).where(eq(matterNotes.matterId, matterId)).orderBy(desc(matterNotes.createdAt)).limit(200),
    db.select().from(matterNotifications).where(eq(matterNotifications.matterId, matterId)).orderBy(desc(matterNotifications.notifiedOn)).limit(200),
    db.select({ id: events.id, kind: events.kind, title: events.title, at: events.startsAt, completed: events.completed }).from(events).where(eq(events.matterId, matterId)).orderBy(desc(events.startsAt)).limit(300),
    db.select({ id: writings.id, title: writings.title, at: writings.createdAt }).from(writings).where(eq(writings.matterId, matterId)).orderBy(desc(writings.createdAt)).limit(200),
    db.select({ id: documents.id, name: documents.name, category: documents.category, at: documents.createdAt }).from(documents).where(eq(documents.matterId, matterId)).orderBy(desc(documents.createdAt)).limit(300),
    db.select({ id: timeEntries.id, on: timeEntries.workedOn, minutes: timeEntries.minutes, description: timeEntries.description, who: users.name }).from(timeEntries).leftJoin(users, eq(users.id, timeEntries.userId)).where(eq(timeEntries.matterId, matterId)).orderBy(desc(timeEntries.workedOn)).limit(300),
    seesBilling ? db.select({ id: invoices.id, number: invoices.number, on: invoices.issueDate, status: invoices.status }).from(invoices).where(and(eq(invoices.matterId, matterId), ne(invoices.status, "borrador"))).limit(100) : Promise.resolve([]),
  ]);
  const pays = seesBilling && invs.length ? await db.select({ id: payments.id, invoiceId: payments.invoiceId, amount: payments.amountCents, on: payments.paidAt }).from(payments).where(inArray(payments.invoiceId, invs.map((i) => i.id))) : [];

  const all: TimelineItem[] = [
    ...notes.map((n) => ({ kind: "nota" as const, at: n.at, title: `Nota${n.author ? ` de ${n.author}` : ""}`, detail: clip(n.body), href: `${base}?tab=notas` })),
    ...notifs.map((n) => ({ kind: "notificacion" as const, at: dayToDate(n.notifiedOn), title: `Notificación: ${getNotificationKind(n.kind)?.label ?? n.kind}`, detail: n.detail ? clip(n.detail) : null, href: `${base}?tab=agenda` })),
    ...evs.map((e) => ({ kind: "plazo" as const, at: e.at, title: `${EVENT_LABEL[e.kind] ?? "Evento"}: ${e.title}`, detail: e.kind === "audiencia" || e.kind === "reunion" ? formatDateTime(e.at) : null, href: `/agenda/${e.id}/editar`, done: e.completed })),
    ...ws.map((w) => ({ kind: "escrito" as const, at: w.at, title: `Escrito: ${w.title}`, href: `/escritos/${w.id}` })),
    ...docs.map((d) => ({ kind: "documento" as const, at: d.at, title: `Documento: ${d.name}`, detail: d.category, href: `/documentos/${d.id}` })),
    ...hours.map((h) => ({ kind: "horas" as const, at: dayToDate(h.on), title: `${formatDuration(h.minutes)}${h.who ? ` · ${h.who}` : ""}`, detail: clip(h.description), href: `${base}?tab=horas` })),
    ...invs.map((i) => ({ kind: "cobro" as const, at: dayToDate(i.on), title: `Factura ${i.number ?? `#${i.id}`} emitida`, detail: i.status === "pagada" ? "Pagada" : null, href: `/facturas/${i.id}` })),
    ...pays.map((p) => ({ kind: "cobro" as const, at: dayToDate(p.on), title: `Pago recibido: ${formatMoney(p.amount)}`, href: `/facturas/${p.invoiceId}` })),
  ];
  const { items, counts } = buildTimeline(all, { kind });

  return (
    <div className="space-y-4">
      <nav aria-label="Filtrar la línea de tiempo" className="flex flex-wrap gap-2">
        <Link href={`${base}?tab=historial`} className={!kind ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={!kind ? "page" : undefined}>
          Todo ({all.length})
        </Link>
        {(Object.keys(TIMELINE_KINDS) as TimelineKind[])
          .filter((k) => counts[k] > 0)
          .map((k) => (
            <Link key={k} href={`${base}?tab=historial&tipo=${k}`} className={kind === k ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={kind === k ? "page" : undefined}>
              {TIMELINE_KINDS[k]} ({counts[k]})
            </Link>
          ))}
      </nav>
      {items.length === 0 ? (
        <div className="card">
          <EmptyState title="Todavía no hay nada en la línea de tiempo">Las notas, plazos, escritos, documentos y horas de este expediente aparecerán aquí por fecha.</EmptyState>
        </div>
      ) : (
        groupByMonth(items, config.locale).map((g) => (
          <section key={g.label} className="card" aria-label={g.label}>
            <h3 className="border-b border-ink-100 px-5 py-2 text-sm font-semibold text-ink-700">{g.label}</h3>
            <ol className="relative px-5 py-3">
              {g.items.map((i, n) => (
                <li key={`${i.kind}-${n}-${i.at.getTime()}`} className="relative flex gap-3 pb-3 last:pb-0">
                  <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[i.kind]} ${i.upcoming ? "ring-2 ring-offset-1 ring-ink-300" : ""}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      {i.href ? (
                        <Link className="link" href={i.href}>
                          {i.title}
                        </Link>
                      ) : (
                        i.title
                      )}
                      {i.done && <span className="ml-2 badge-green">Hecho</span>}
                      {i.upcoming && <span className="ml-2 badge-gray">Próximo</span>}
                    </p>
                    {i.detail && <p className="text-xs text-ink-600">{i.detail}</p>}
                  </div>
                  <time className="shrink-0 text-xs tabular-nums text-ink-500" dateTime={i.at.toISOString()}>
                    {formatDate(i.at)}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}
