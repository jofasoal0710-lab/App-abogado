import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { ConfirmButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, matters, recurringInvoices } from "@/db/schema";
import { clientAccessSql, matterAccessSql } from "@/lib/access";
import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { isDue } from "@/lib/recurring";
import { deleteRecurringAction, toggleRecurringAction } from "./actions";
import { RuleForm } from "./rule-form";
import { RunNowButton } from "./run-button";

export const metadata: Metadata = { title: "Cobros recurrentes" };

export default async function RecurringPage() {
  const user = await requirePermission("facturacion.emitir");
  const today = todayISO();
  const [rules, clientList, matterList] = await Promise.all([
    db
      .select({ r: recurringInvoices, client: clients.name, matterNumber: matters.number })
      .from(recurringInvoices)
      .innerJoin(clients, eq(clients.id, recurringInvoices.clientId))
      .leftJoin(matters, eq(matters.id, recurringInvoices.matterId))
      .where(and(clientAccessSql(user, clients.id)))
      .orderBy(asc(clients.name)),
    db.select({ id: clients.id, name: clients.name }).from(clients).where(clientAccessSql(user, clients.id)).orderBy(asc(clients.name)),
    db
      .select({ id: matters.id, number: matters.number, title: matters.title, clientId: matters.clientId })
      .from(matters)
      .where(and(inArray(matters.status, ["abierto", "en_curso", "en_espera"]), matterAccessSql(user, matters.id)))
      .orderBy(asc(matters.number)),
  ]);
  return (
    <>
      <PageHeader
        title="Cobros recurrentes"
        subtitle="Iguala mensual y otros cobros que se repiten: cada mes se prepara un borrador para que lo revises y lo emitas."
        actions={<Link href="/facturas" className="btn-secondary">Volver a facturas</Link>}
      />
      <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        La app nunca emite sola: solo deja el borrador. Aparece en Pendientes como «Facturas sin emitir» hasta que lo emitas.
      </p>
      <RuleForm clients={clientList.map((c) => ({ id: c.id, label: c.name }))} matters={matterList.map((m) => ({ id: m.id, label: `${m.number} · ${m.title}`, clientId: m.clientId }))} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink-900">Cobros programados</h2>
        <RunNowButton />
      </div>
      <div className="card mt-2" data-testid="lista-recurrentes">
        {rules.length === 0 ? (
          <EmptyState title="Todavía no hay cobros recurrentes">Programa el primero con el formulario de arriba.</EmptyState>
        ) : (
          <ul className="divide-y divide-ink-100">
            {rules.map(({ r, client, matterNumber }) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm" data-testid="recurrente">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink-900">{client}{matterNumber ? ` · ${matterNumber}` : ""}</p>
                  <p className="text-ink-700">{r.description} · {formatMoney(r.amountCents)} + IVA · el día {r.dayOfMonth} de cada mes</p>
                  <p className="text-xs text-ink-600">
                    {!r.active ? "En pausa" : r.lastMonth ? `Último borrador: ${r.lastMonth}` : "Aún sin borradores"}
                    {r.active && isDue(r, today) ? " · toca preparar el de este mes" : ""}
                  </p>
                </div>
                <span className={r.active ? "badge-green" : "badge-gray"}>{r.active ? "Activo" : "En pausa"}</span>
                <form action={toggleRecurringAction.bind(null, r.id)}><button className="btn-secondary btn-sm">{r.active ? "Pausar" : "Reanudar"}</button></form>
                <form action={deleteRecurringAction.bind(null, r.id)}>
                  <ConfirmButton message="¿Quitar este cobro recurrente? Los borradores ya preparados no se borran." className="btn-ghost btn-sm text-red-700">Quitar</ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
