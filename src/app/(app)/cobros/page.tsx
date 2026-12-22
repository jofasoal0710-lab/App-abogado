import type { Metadata } from "next";
import { customTemplates } from "@/lib/message-templates";
import { fillTemplate } from "@/lib/message-templates-core";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { Disclosure } from "@/components/disclosure";
import { requirePermission } from "@/lib/auth";
import { config } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { AGING_LABELS, AGING_ORDER, agingBucket, agingTotals, buildCollectionMessage, collectionVars, suggestedTone, type CollectionTone } from "@/lib/collections";
import { loadClientDebts } from "@/lib/collections-db";
import { CollectionMessage } from "./collection-card";

export const metadata: Metadata = { title: "Avisos de cobro" };

const BUCKET_TONE: Record<string, string> = {
  al_dia: "text-ink-700",
  "1_30": "text-amber-700",
  "31_60": "text-amber-800",
  "61_90": "text-red-700",
  "90_mas": "text-red-800 font-semibold",
};

function phoneDigits(phone: string | null): string | null {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.length === 8) d = `506${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export default async function CollectionsPage() {
  const user = await requirePermission("facturacion.ver");
  const debts = await loadClientDebts(user);
  const custom = await customTemplates();
  const totals = agingTotals(debts);
  const grand = AGING_ORDER.reduce((s, k) => s + totals[k], 0);

  return (
    <>
      <PageHeader
        title="Avisos de cobro"
        subtitle="Facturas emitidas con saldo pendiente, por cliente y antigüedad."
        actions={<Link href="/facturas" className="btn-secondary">Ver facturas</Link>}
      />
      {debts.length === 0 ? (
        <div className="card"><EmptyState title="No hay saldos pendientes">Todas las facturas emitidas que puedes ver están pagadas.</EmptyState></div>
      ) : (
        <>
          <section aria-label="Saldo por antigüedad" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {AGING_ORDER.map((k) => (
              <div key={k} className="card p-3">
                <p className="text-xs text-ink-500">{AGING_LABELS[k]}</p>
                <p className={`mt-1 font-semibold tabular-nums ${totals[k] > 0 ? BUCKET_TONE[k] : "text-ink-500"}`}>{formatMoney(totals[k])}</p>
              </div>
            ))}
            <div className="card p-3">
              <p className="text-xs text-ink-500">Total por cobrar</p>
              <p className="mt-1 font-semibold tabular-nums text-ink-900">{formatMoney(grand)}</p>
            </div>
          </section>
          <ul className="space-y-4">
            {debts.map((d) => {
              const messages = Object.fromEntries(
                (["amable", "firme", "ultimo"] as CollectionTone[]).map((tone) => {
                  const own = custom[`cobro_${tone}` as const];
                  const input = { clientName: d.clientName, invoices: d.invoices, firmName: config.firmName, senderName: user.name };
                  return [tone, own ? fillTemplate(own, collectionVars(input)) : buildCollectionMessage({ tone, ...input })];
                }),
              ) as Record<CollectionTone, string>;
              const bucket = agingBucket(d.maxDaysOverdue);
              return (
                <li key={d.clientId} className="card p-4" data-testid="deudor">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-ink-900">
                        <Link href={`/clientes/${d.clientId}`} className="link">{d.clientName}</Link>
                      </h2>
                      <p className={`text-sm ${BUCKET_TONE[bucket]}`}>
                        {d.maxDaysOverdue > 0 ? `${d.maxDaysOverdue} días de atraso máximo` : "Sin vencer todavía"} · {AGING_LABELS[bucket]}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-semibold tabular-nums text-ink-900">{formatMoney(d.totalCents)}</p>
                      {d.overdueCents > 0 && d.overdueCents !== d.totalCents && <p className="text-xs text-ink-500">vencido: {formatMoney(d.overdueCents)}</p>}
                    </div>
                  </div>
                  <table className="mt-3 w-full text-sm">
                    <caption className="sr-only">Facturas pendientes de {d.clientName}</caption>
                    <thead>
                      <tr className="text-left text-xs text-ink-500">
                        <th className="py-1 font-medium">Factura</th>
                        <th className="py-1 font-medium">Vence</th>
                        <th className="py-1 font-medium">Atraso</th>
                        <th className="py-1 text-right font-medium">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.invoices.map((i) => (
                        <tr key={i.id} className="border-t border-ink-100">
                          <td className="py-1.5"><Link href={`/facturas/${i.id}`} className="link">{i.number ?? "sin número"}</Link></td>
                          <td className="py-1.5">{i.dueDate ? formatDate(i.dueDate) : "—"}</td>
                          <td className={`py-1.5 ${BUCKET_TONE[agingBucket(i.daysOverdue)]}`}>{i.daysOverdue > 0 ? `${i.daysOverdue} d` : "al día"}</td>
                          <td className="py-1.5 text-right tabular-nums">{formatMoney(i.outstandingCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={`/api/clientes/${d.clientId}/estado-cuenta`} className="btn-secondary btn-sm">Estado de cuenta (PDF)</a>
                  </div>
                  <Disclosure summary="Preparar mensaje de cobro" className="mt-3" summaryClassName="link cursor-pointer text-sm font-medium">
                    <CollectionMessage
                      messages={messages}
                      suggested={suggestedTone(d.maxDaysOverdue)}
                      phoneDigits={phoneDigits(d.phone)}
                      email={d.email}
                      subject={`Saldo pendiente con ${config.firmName}`}
                    />
                  </Disclosure>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
