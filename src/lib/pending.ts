import "server-only";
import { pendingPaymentNotices, unreadClientMessages } from "./portal-extra";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, documentRequestItems, documentRequests, events, invoices, matters, timeEntries } from "@/db/schema";
import { invoiceAccessSql, matterAccessSql } from "./access";
import type { CurrentUser } from "./auth";
import { addDaysISO, todayISO } from "./dates";
import { can } from "./permissions";
import { budgetAlerts, type BudgetAlert } from "./budget-db";

/** Días sin ningún movimiento a partir de los cuales un expediente activo se marca como «sin movimiento». */
export const STALE_DAYS = 30;

export type StaleMatter = { id: number; number: string; title: string; client: string; lastAt: Date; days: number };

/**
 * Expedientes abiertos o en curso sin ninguna nota, documento, plazo ni hora desde hace `days` días.
 * Solo los que la persona puede ver; con `mine`, solo los suyos.
 */
export async function staleMatters(user: CurrentUser, opts: { days?: number; mine?: boolean; limit?: number } = {}): Promise<StaleMatter[]> {
  const days = opts.days ?? STALE_DAYS;
  const mine = opts.mine ? sql`and m.responsible_id = ${user.id}` : sql``;
  const rows = (
    await db.execute<{ id: number; number: string; title: string; client: string; last_at: Date }>(sql`
      select * from (
        select m.id, m.number, m.title, c.name as client,
          greatest(
            m.opened_at::timestamptz,
            coalesce((select max(created_at) from matter_notes where matter_id = m.id), 'epoch'::timestamptz),
            coalesce((select max(created_at) from documents where matter_id = m.id), 'epoch'::timestamptz),
            coalesce((select max(created_at) from events where matter_id = m.id), 'epoch'::timestamptz),
            coalesce((select max(completed_at) from events where matter_id = m.id), 'epoch'::timestamptz),
            coalesce((select max(worked_on)::timestamptz from time_entries where matter_id = m.id), 'epoch'::timestamptz)
          ) as last_at
        from matters m join clients c on c.id = m.client_id
        where m.status in ('abierto', 'en_curso') ${mine} and ${matterAccessSql(user, sql`m.id`)}
      ) x where x.last_at < now() - make_interval(days => ${days})
      order by x.last_at asc limit ${opts.limit ?? 50}`)
  ).rows;
  const now = Date.now();
  return rows.map((r) => ({ id: r.id, number: r.number, title: r.title, client: r.client, lastAt: new Date(r.last_at), days: Math.floor((now - new Date(r.last_at).getTime()) / 86_400_000) }));
}

export type PendingBundle = {
  stale: StaleMatter[];
  unassigned: { id: number; title: string; kind: string; startsAt: Date; matterId: number | null; number: string | null }[];
  drafts: { id: number; client: string; createdAt: Date; matterId: number | null }[];
  unbilled: { matterId: number; number: string; title: string; minutes: number; oldest: string }[];
  requests: { id: number; matterId: number; number: string; message: string | null; createdAt: Date; missing: number }[];
  messages: Awaited<ReturnType<typeof unreadClientMessages>>;
  notices: Awaited<ReturnType<typeof pendingPaymentNotices>>;
  budgets: BudgetAlert[];
};

/** Todo lo que está parado y se puede estar olvidando, solo de lo que la persona puede ver. */
export async function pendingFor(user: CurrentUser): Promise<PendingBundle> {
  const billing = can(user, "facturacion.ver");
  const today = todayISO();
  const [stale, unassigned, drafts, unbilled, requests] = await Promise.all([
    staleMatters(user),
    db
      .select({ id: events.id, title: events.title, kind: events.kind, startsAt: events.startsAt, matterId: events.matterId, number: matters.number })
      .from(events)
      .leftJoin(matters, eq(matters.id, events.matterId))
      .where(and(isNull(events.assignedId), eq(events.completed, false), matterAccessSql(user, events.matterId, { orNone: true })))
      .orderBy(asc(events.startsAt))
      .limit(50),
    billing
      ? db
          .select({ id: invoices.id, client: clients.name, createdAt: invoices.createdAt, matterId: invoices.matterId })
          .from(invoices)
          .innerJoin(clients, eq(clients.id, invoices.clientId))
          .where(and(eq(invoices.status, "borrador"), lt(invoices.createdAt, sql`now() - interval '3 days'`), invoiceAccessSql(user)))
          .orderBy(asc(invoices.createdAt))
          .limit(50)
      : Promise.resolve([]),
    billing
      ? db
          .select({
            matterId: matters.id,
            number: matters.number,
            title: matters.title,
            minutes: sql<number>`sum(${timeEntries.minutes})::int`,
            oldest: sql<string>`min(${timeEntries.workedOn})::text`,
          })
          .from(timeEntries)
          .innerJoin(matters, eq(matters.id, timeEntries.matterId))
          .where(and(eq(timeEntries.billable, true), isNull(timeEntries.invoiceId), lt(timeEntries.workedOn, addDaysISO(today, -30)), matterAccessSql(user, matters.id)))
          .groupBy(matters.id, matters.number, matters.title)
          .orderBy(sql`min(${timeEntries.workedOn})`)
          .limit(50)
      : Promise.resolve([]),
    db
      .select({
        id: documentRequests.id,
        matterId: documentRequests.matterId,
        number: matters.number,
        message: documentRequests.message,
        createdAt: documentRequests.createdAt,
        missing: sql<number>`count(${documentRequestItems.id}) filter (where ${documentRequestItems.receivedAt} is null)::int`,
      })
      .from(documentRequests)
      .innerJoin(matters, eq(matters.id, documentRequests.matterId))
      .innerJoin(documentRequestItems, eq(documentRequestItems.requestId, documentRequests.id))
      .where(and(isNull(documentRequests.closedAt), lt(documentRequests.createdAt, sql`now() - interval '7 days'`), matterAccessSql(user, documentRequests.matterId)))
      .groupBy(documentRequests.id, matters.number)
      .having(sql`count(${documentRequestItems.id}) filter (where ${documentRequestItems.receivedAt} is null) > 0`)
      .orderBy(asc(documentRequests.createdAt))
      .limit(50),
  ]);
  const [messages, notices, budgets] = await Promise.all([unreadClientMessages(user), pendingPaymentNotices(user), billing ? budgetAlerts(user) : Promise.resolve([])]);
  return { stale, unassigned, drafts, unbilled, requests, messages, notices, budgets };
}
