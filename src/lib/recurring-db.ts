import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, invoiceItems, invoices, matters, recurringInvoices } from "@/db/schema";
import { asActor } from "./data-audit";
import { config } from "./config";
import { todayISO } from "./dates";
import { isDue, lineDescription, monthOf } from "./recurring";

export type RecurringResult = { checked: number; created: number; ids: number[] };

/**
 * Prepara, como BORRADOR, la factura del mes de cada regla activa a la que ya le toca. Nunca la emite:
 * queda en Pendientes («Facturas sin emitir») para que una persona la revise. Es idempotente: el mes se
 * «reclama» con un UPDATE condicional, así que dos ejecuciones simultáneas no duplican el borrador.
 */
export async function runRecurring(opts: { today?: string } = {}): Promise<RecurringResult> {
  const today = opts.today ?? todayISO();
  const month = monthOf(today);
  const rules = await db.select().from(recurringInvoices).where(eq(recurringInvoices.active, true));
  const result: RecurringResult = { checked: rules.length, created: 0, ids: [] };
  for (const rule of rules) {
    if (!isDue(rule, today)) continue;
    // Si el expediente ya se cerró o se archivó, no se prepara nada (y el mes no se «reclama»: si se reabre, se prepara).
    if (rule.matterId !== null) {
      const [m] = await db.select({ status: matters.status }).from(matters).where(eq(matters.id, rule.matterId)).limit(1);
      if (!m || m.status === "cerrado" || m.status === "archivado") continue;
    }
    const id = await asActor(rule.createdById ?? 0, async (tx) => {
      const claimed = await tx
        .update(recurringInvoices)
        .set({ lastMonth: month })
        .where(and(eq(recurringInvoices.id, rule.id), eq(recurringInvoices.active, true), sql`${recurringInvoices.lastMonth} is distinct from ${month}`))
        .returning({ id: recurringInvoices.id });
      if (!claimed[0]) return null;
      const [client] = await tx.select({ type: clients.type }).from(clients).where(eq(clients.id, rule.clientId)).limit(1);
      if (!client) return null;
      const [inv] = await tx
        .insert(invoices)
        .values({
          clientId: rule.clientId,
          matterId: rule.matterId,
          issueDate: today,
          taxRate: config.defaultTaxRate,
          withholdingRate: client.type === "empresa" ? config.defaultWithholdingRate : 0,
          notes: "Preparada automáticamente (factura recurrente). Revísala antes de emitirla.",
        })
        .returning({ id: invoices.id });
      await tx.insert(invoiceItems).values({ invoiceId: inv.id, description: lineDescription(rule.description, today), unit: "unidades", quantity: 100, unitPriceCents: rule.amountCents });
      return inv.id;
    }).catch((err) => {
      console.error("[recurrentes] no se pudo preparar la regla", rule.id, err);
      return null;
    });
    if (id) {
      result.created += 1;
      result.ids.push(id);
    }
  }
  return result;
}
