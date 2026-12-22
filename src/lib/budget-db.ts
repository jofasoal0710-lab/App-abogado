import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, matters, timeEntries } from "@/db/schema";
import { matterAccessSql } from "./access";
import type { CurrentUser } from "./auth";
import { budgetStatus, type BudgetStatus } from "./budget";

/** Valor (céntimos) de las horas facturables registradas en un expediente. */
export async function consumedFor(matterId: number): Promise<number> {
  const [r] = await db
    .select({ c: sql<number>`coalesce(sum(round(${timeEntries.minutes}::bigint * ${timeEntries.rateCents} / 60.0)), 0)::float8` })
    .from(timeEntries)
    .where(and(eq(timeEntries.matterId, matterId), eq(timeEntries.billable, true)));
  return r?.c ?? 0;
}

export type BudgetAlert = BudgetStatus & { matterId: number; number: string; title: string; client: string };

/** Expedientes activos con presupuesto que ya están cerca del tope o lo pasaron (solo los que la persona ve). */
export async function budgetAlerts(user: CurrentUser): Promise<BudgetAlert[]> {
  const rows = await db
    .select({
      matterId: matters.id,
      number: matters.number,
      title: matters.title,
      client: clients.name,
      budget: matters.budgetCents,
      consumed: sql<number>`coalesce((select sum(round(t.minutes::bigint * t.rate_cents / 60.0)) from time_entries t where t.matter_id = ${matters.id} and t.billable), 0)::float8`,
    })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .where(and(isNotNull(matters.budgetCents), sql`${matters.status} in ('abierto','en_curso','en_espera')`, matterAccessSql(user, matters.id)))
    .limit(200);
  return rows
    .map((r) => ({ matterId: r.matterId, number: r.number, title: r.title, client: r.client, ...budgetStatus(r.consumed, r.budget) }))
    .filter((r) => r.level === "aviso" || r.level === "excedido")
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 50);
}
