import type { Metadata } from "next";
import Link from "next/link";
import { Field, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { effectiveRateCents, fmtHours, PERIOD_PRESETS, realizationPct, resolvePeriod, rollUpByClient, type ProfitRow } from "@/lib/report-calc";
import { profitabilityByMatter } from "@/lib/reports";

export const metadata: Metadata = { title: "Rentabilidad" };

type SP = { periodo?: string; desde?: string; hasta?: string };

/** Realización: verde desde 90 %, ámbar entre 60 y 89 %, rojo por debajo. El color nunca va solo: siempre hay número. */
function Realization({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-ink-500">—</span>;
  const cls = pct >= 90 ? "badge-green" : pct >= 60 ? "badge-amber" : "badge-red";
  return <span className={cls}>{pct} %</span>;
}

function BudgetCell({ r }: { r: ProfitRow }) {
  if (r.budgetCents == null) return <span className="text-ink-500">—</span>;
  const used = r.hoursValueCents;
  const pct = r.budgetCents > 0 ? Math.round((used / r.budgetCents) * 100) : 0;
  return (
    <span className="tabular-nums">
      {pct} % <span className="text-xs text-ink-500">de {formatMoney(r.budgetCents)}</span>
    </span>
  );
}

function ProfitTable({ rows, testid, firstCol }: { rows: ProfitRow[]; testid: string; firstCol: string }) {
  if (rows.length === 0) return <p className="text-sm text-ink-500">Sin datos en este periodo.</p>;
  return (
    <table className="w-full min-w-[780px] text-sm" data-testid={testid}>
      <thead>
        <tr className="border-b border-ink-200 text-left text-xs uppercase tracking-wide text-ink-500">
          <th className="py-2 pr-3 font-medium">{firstCol}</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Horas</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Valor de las horas</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Facturado</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Cobrado</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium" title="Facturado ÷ horas facturables">Tarifa</th>
          <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Realización</th>
          <th className="whitespace-nowrap py-2 pl-3 text-right font-medium">Presupuesto</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        {rows.map((r) => {
          const eff = effectiveRateCents(r.invoicedCents, r.billableMinutes);
          return (
            <tr key={r.key} data-testid="rentabilidad-fila">
              <td className="py-2 pr-3">
                <Link href={r.href} className="link font-medium">{r.label}</Link>
                {r.detail && <span className="block max-w-[28ch] truncate text-xs text-ink-500" title={r.detail}>{r.detail}</span>}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{fmtHours(r.minutes)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(r.hoursValueCents)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(r.invoicedCents)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(r.paidCents)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{eff == null ? "—" : `${formatMoney(eff)}/h`}</td>
              <td className="px-3 py-2 text-right"><Realization pct={realizationPct(r.invoicedCents, r.hoursValueCents)} /></td>
              <td className="py-2 pl-3 text-right"><BudgetCell r={r} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default async function ProfitabilityPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("reportes.ver");
  const sp = await searchParams;
  const today = todayISO();
  const p = resolvePeriod({ preset: sp.periodo, from: sp.desde, to: sp.hasta }, today);
  const byMatter = await profitabilityByMatter(user, p, today);
  const byClient = rollUpByClient(byMatter);
  const tot = byMatter.reduce(
    (a, r) => ({ minutes: a.minutes + r.minutes, value: a.value + r.hoursValueCents, invoiced: a.invoiced + r.invoicedCents, paid: a.paid + r.paidCents, billable: a.billable + r.billableMinutes }),
    { minutes: 0, value: 0, invoiced: 0, paid: 0, billable: 0 },
  );
  const real = realizationPct(tot.invoiced, tot.value);
  const eff = effectiveRateCents(tot.invoiced, tot.billable);

  return (
    <>
      <PageHeader
        title="Rentabilidad"
        subtitle={`Periodo: ${p.label}. Horas trabajadas contra lo facturado y cobrado, por cliente y por expediente. Solo cuentan los expedientes a los que tienes acceso.`}
        actions={<Link href="/reportes" className="btn-secondary btn-sm">← Reportes</Link>}
      />
      <form className="no-print card card-pad mb-6 grid gap-3 sm:grid-cols-4" action="/reportes/rentabilidad">
        <Field label="Periodo">
          <select className="input" name="periodo" defaultValue={p.key}>
            {p.key === "personalizado" && <option value="personalizado">Personalizado (fechas)</option>}
            {Object.entries(PERIOD_PRESETS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="O desde"><input className="input" type="date" name="desde" defaultValue={p.key === "personalizado" ? p.from : ""} /></Field>
        <Field label="hasta"><input className="input" type="date" name="hasta" defaultValue={p.key === "personalizado" ? p.to : ""} /></Field>
        <div className="self-end"><button className="btn-primary w-full">Ver rentabilidad</button></div>
      </form>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="rentabilidad-kpis">
        {[
          { l: "Valor de las horas", v: formatMoney(tot.value), h: `${fmtHours(tot.minutes)} h trabajadas` },
          { l: "Facturado", v: formatMoney(tot.invoiced), h: "neto de rectificativas" },
          { l: "Cobrado de lo facturado", v: formatMoney(tot.paid), h: tot.invoiced > 0 ? `${Math.round((tot.paid / tot.invoiced) * 100)} % de lo facturado` : "sin facturas" },
          { l: "Realización", v: real == null ? "—" : `${real} %`, h: eff == null ? "sin horas facturables" : `tarifa efectiva ${formatMoney(eff)}/h` },
        ].map((k) => (
          <div key={k.l} className="card card-pad">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{k.l}</p>
            <p className="mt-1 font-serif text-2xl font-semibold text-ink-900">{k.v}</p>
            <p className="mt-1 text-xs text-ink-500">{k.h}</p>
          </div>
        ))}
      </div>

      <section className="card mb-6" aria-labelledby="por-cliente">
        <div className="border-b border-ink-100 px-5 py-3">
          <h2 id="por-cliente" className="font-serif text-lg font-semibold">Por cliente</h2>
        </div>
        <div tabIndex={0} className="overflow-x-auto px-5 py-4"><ProfitTable rows={byClient} testid="rentabilidad-clientes" firstCol="Cliente" /></div>
      </section>
      <section className="card mb-6" aria-labelledby="por-expediente">
        <div className="border-b border-ink-100 px-5 py-3">
          <h2 id="por-expediente" className="font-serif text-lg font-semibold">Por expediente</h2>
        </div>
        <div tabIndex={0} className="overflow-x-auto px-5 py-4"><ProfitTable rows={byMatter.slice(0, 100)} testid="rentabilidad-expedientes" firstCol="Expediente" /></div>
      </section>
      <p className="text-xs text-ink-500">
        Cómo se calcula: <strong>valor de las horas</strong> = minutos facturables × tarifa de cada registro. <strong>Realización</strong> = facturado ÷ valor de las horas del mismo periodo. <strong>Tarifa efectiva</strong> = facturado ÷ horas facturables.
        Una factura emitida en un periodo distinto al de las horas puede dar una realización mayor o menor a 100 %: para un expediente largo, mira un periodo amplio (por ejemplo «Últimos 12 meses»).
      </p>
    </>
  );
}
