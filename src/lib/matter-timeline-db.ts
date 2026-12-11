import "server-only";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { documents, events, invoices, matterNotes, matterNotifications, payments, timeEntries, users, writings } from "@/db/schema";
import { formatDateTime } from "@/lib/dates";
import { formatDuration, formatMoney } from "@/lib/money";
import { getNotificationKind } from "@/lib/notification-deadlines";
import { dayToDate, type TimelineItem } from "@/lib/matter-timeline";

const EVENT_LABEL: Record<string, string> = { audiencia: "Audiencia", plazo: "Plazo", reunion: "Reunión", tarea: "Tarea" };

/** Todo lo que pasó en el expediente. Quien llama ya comprobó el acceso; la facturación solo si `seesBilling`. */
export async function loadTimelineItems(matterId: number, base: string, seesBilling: boolean, clipLen = 160): Promise<TimelineItem[]> {
  const clip = (s: string, n = clipLen) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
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
  return all;
}
