"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { analyzeStatementAction, registerBankPaymentsAction, type AnalyzeState, type RegisterResult } from "./actions";
import { formatMoney } from "@/lib/money";

const CONF = { alta: "Coincide", media: "Revisar", ninguna: "Sin factura" } as const;
const CONF_CLASS = { alta: "bg-emerald-100 text-emerald-900", media: "bg-amber-100 text-amber-900", ninguna: "bg-ink-100 text-ink-700" } as const;

export function ReconcileForm() {
  const [state, action, analyzing] = useActionState<AnalyzeState, FormData>(analyzeStatementAction, undefined);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [result, setResult] = useState<RegisterResult | null>(null);
  const [saving, start] = useTransition();
  const [seen, setSeen] = useState<AnalyzeState>(undefined);
  // Cuando llega un análisis nuevo, se marcan por defecto solo los que coinciden con seguridad.
  if (state !== seen) {
    setSeen(state);
    setResult(null);
    setPicked(Object.fromEntries((state?.proposals ?? []).map((p) => [p.row.line, p.confidence === "alta" && p.invoiceId !== null])));
  }
  const proposals = state?.proposals ?? [];
  const chosen = proposals.filter((p) => picked[p.row.line] && p.invoiceId !== null);
  const total = chosen.reduce((s, p) => s + p.row.amountCents, 0);
  return (
    <div className="space-y-4">
      <form action={action} className="card card-pad space-y-3">
        <label className="block text-sm">
          <span className="label">Estado de cuenta (CSV)</span>
          <input type="file" name="file" accept=".csv,.txt,text/csv" className="input" required data-testid="conciliar-archivo" />
        </label>
        <p className="text-xs text-ink-600">Solo se leen los depósitos (créditos). El archivo no se guarda: se analiza y se descarta. Hace falta una fila de títulos con «Fecha» y «Crédito» (o «Monto»).</p>
        <button className="btn-primary btn-sm" disabled={analyzing} data-testid="conciliar-analizar">
          {analyzing ? "Analizando…" : "Analizar"}
        </button>
        {state?.error && (
          <p className="text-sm text-red-700" role="alert" data-testid="conciliar-error">
            {state.error}
          </p>
        )}
      </form>

      {proposals.length > 0 && (
        <section className="card" aria-labelledby="h-prop" data-testid="conciliar-resultado">
          <div className="border-b border-ink-100 p-4">
            <h2 id="h-prop" className="font-serif text-lg font-semibold">
              {proposals.length} {proposals.length === 1 ? "depósito" : "depósitos"} en {state?.fileName}
            </h2>
            <p className="mt-1 text-sm text-ink-600">
              Marque los que quiere registrar como cobro. Los «Coincide» vienen marcados; revise los demás.
              {(state?.debitsSkipped ?? 0) > 0 && ` Se omitieron ${state?.debitsSkipped} retiros.`}
              {(state?.invalid ?? 0) > 0 && ` ${state?.invalid} filas no se pudieron leer.`}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-600">
                  <th scope="col" className="px-3 py-2">Registrar</th>
                  <th scope="col" className="px-3 py-2">Fecha</th>
                  <th scope="col" className="px-3 py-2">Depósito</th>
                  <th scope="col" className="px-3 py-2 text-right">Monto</th>
                  <th scope="col" className="px-3 py-2">Factura</th>
                </tr>
              </thead>
              <tbody>
                {proposals.map((p) => (
                  <tr key={p.row.line} className="border-t border-ink-100 align-top" data-testid={`dep-${p.row.line}`}>
                    <td className="px-3 py-2">
                      <input type="checkbox" disabled={p.invoiceId === null} checked={!!picked[p.row.line] && p.invoiceId !== null} onChange={(e) => setPicked({ ...picked, [p.row.line]: e.target.checked })} aria-label={`Registrar el depósito de ${formatMoney(p.row.amountCents)} del ${p.row.date}`} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{p.row.date.split("-").reverse().join("/")}</td>
                    <td className="px-3 py-2">
                      <span className="block max-w-[18rem] truncate">{p.row.description || "—"}</span>
                      {p.row.reference && <span className="text-xs text-ink-600">Ref. {p.row.reference}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(p.row.amountCents)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${CONF_CLASS[p.confidence]}`}>{CONF[p.confidence]}</span>
                      {p.invoiceId !== null ? (
                        <span className="ml-2">
                          <Link className="link" href={`/facturas/${p.invoiceId}`}>{p.invoiceNumber}</Link> · {p.clientName}
                        </span>
                      ) : null}
                      <span className="block text-xs text-ink-600">{p.reason}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-100 p-4">
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={saving || chosen.length === 0}
              data-testid="conciliar-registrar"
              onClick={() => start(async () => setResult(await registerBankPaymentsAction(chosen.map((p) => ({ invoiceId: p.invoiceId!, amountCents: p.row.amountCents, date: p.row.date, reference: p.row.reference || p.row.description })))))}
            >
              {saving ? "Registrando…" : chosen.length === 1 ? `Registrar 1 cobro (${formatMoney(total)})` : `Registrar ${chosen.length} cobros (${formatMoney(total)})`}
            </button>
            {result && (
              <p className={`text-sm ${result.failed.length ? "text-amber-800" : "text-emerald-800"}`} role="status" data-testid="conciliar-listo">
                {result.ok > 0 && `✓ Se registraron ${result.ok} cobros. `}
                {result.failed.length > 0 && `${result.failed.length} no se pudieron registrar: ${result.failed.map((f) => f.error).join(" ")}`}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
