import "server-only";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { invoiceAccessSql } from "@/lib/access";
import type { AccessUser } from "@/lib/access-rules";
import { todayISO } from "@/lib/dates";
import { summarizeInvoice } from "@/lib/invoices";
import { loadAdjustments } from "@/lib/invoice-queries";
import { daysOverdue, type ClientDebt } from "@/lib/collections";

/** Facturas emitidas con saldo, agrupadas por cliente. Solo las que el usuario puede ver. */
export async function loadClientDebts(user: AccessUser, opts: { clientId?: number } = {}): Promise<ClientDebt[]> {
  const today = todayISO();
  const conds: SQL[] = [eq(invoices.status, "emitida"), eq(invoices.kind, "factura"), invoiceAccessSql(user)];
  if (opts.clientId) conds.push(eq(invoices.clientId, opts.clientId));
  const ids = await db.select({ id: invoices.id }).from(invoices).where(and(...conds));
  if (ids.length === 0) return [];
  const rows = await db.query.invoices.findMany({
    where: inArray(invoices.id, ids.map((r) => r.id)),
    with: { client: true, items: true, payments: true },
  });
  const adjustments = await loadAdjustments(db, rows.map((r) => r.id));
  const byClient = new Map<number, ClientDebt>();
  for (const inv of rows) {
    const s = summarizeInvoice(inv, today, adjustments.get(inv.id));
    if (s.outstandingCents <= 0) continue;
    const late = daysOverdue(inv.dueDate, today);
    let d = byClient.get(inv.clientId);
    if (!d) {
      d = { clientId: inv.clientId, clientName: inv.client.name, phone: inv.client.phone, email: inv.client.email, invoices: [], totalCents: 0, overdueCents: 0, maxDaysOverdue: 0 };
      byClient.set(inv.clientId, d);
    }
    d.invoices.push({ id: inv.id, number: inv.number, dueDate: inv.dueDate, outstandingCents: s.outstandingCents, daysOverdue: late });
    d.totalCents += s.outstandingCents;
    if (late > 0) d.overdueCents += s.outstandingCents;
    d.maxDaysOverdue = Math.max(d.maxDaysOverdue, late);
  }
  const out = [...byClient.values()];
  for (const d of out) d.invoices.sort((a, b) => b.daysOverdue - a.daysOverdue);
  return out.sort((a, b) => b.maxDaysOverdue - a.maxDaysOverdue || b.totalCents - a.totalCents);
}
