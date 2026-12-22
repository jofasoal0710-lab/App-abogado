import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type Db } from "@/db";
import { documentRequests, events, invoices, matterFunds, timeEntries } from "@/db/schema";
import { fundBalanceSql } from "@/lib/funds-db";
import { summarizeInvoice } from "@/lib/invoices";
import { loadAdjustments } from "@/lib/invoice-queries";
import { todayISO } from "@/lib/dates";
import type { ClosingFacts } from "@/lib/matter-closing";

/** Datos para la lista de control del cierre. Quien llama ya comprobó el acceso al expediente. */
export async function loadClosingFacts(matterId: number, dbx: Db = db): Promise<ClosingFacts & { outstandingCents: number }> {
  const today = todayISO();
  const [ev] = await dbx
    .select({
      pending: sql<number>`count(*) filter (where ${events.startsAt} >= now())::int`,
      overdue: sql<number>`count(*) filter (where ${events.startsAt} < now())::int`,
    })
    .from(events)
    .where(and(eq(events.matterId, matterId), eq(events.completed, false)));
  const [hours] = await dbx
    .select({
      minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
      cents: sql<number>`coalesce(sum(round(${timeEntries.minutes}::bigint * ${timeEntries.rateCents} / 60.0)), 0)::float8`,
    })
    .from(timeEntries)
    .where(and(eq(timeEntries.matterId, matterId), eq(timeEntries.billable, true), isNull(timeEntries.invoiceId)));
  const invs = await dbx.query.invoices.findMany({
    where: eq(invoices.matterId, matterId),
    with: { items: true, payments: true },
  });
  const adjustments = await loadAdjustments(dbx, invs.filter((i) => i.kind === "factura").map((i) => i.id));
  const openInvoices = invs
    .map((i) => ({ number: i.number, outstandingCents: summarizeInvoice(i, today, adjustments.get(i.id)).outstandingCents }))
    .filter((i) => i.outstandingCents > 0);
  const draftInvoices = invs.filter((i) => i.status === "borrador").length;
  const [funds] = await dbx.select({ balance: fundBalanceSql }).from(matterFunds).where(eq(matterFunds.matterId, matterId));
  const [reqs] = await dbx
    .select({ n: sql<number>`count(*)::int` })
    .from(documentRequests)
    .where(and(eq(documentRequests.matterId, matterId), isNull(documentRequests.closedAt)));
  return {
    pendingEvents: ev?.pending ?? 0,
    overdueEvents: ev?.overdue ?? 0,
    unbilledMinutes: hours?.minutes ?? 0,
    unbilledCents: hours?.cents ?? 0,
    openInvoices,
    draftInvoices,
    fundBalanceCents: Math.round(funds?.balance ?? 0),
    openRequests: reqs?.n ?? 0,
    outstandingCents: openInvoices.reduce((s, i) => s + i.outstandingCents, 0),
  };
}

/** Las comprobaciones económicas solo se muestran a quien ve la facturación. */
export const BILLING_CHECKS = new Set(["horas", "facturas", "borradores", "fondos"]);
