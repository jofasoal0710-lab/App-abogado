"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { counterclaimWarnings, type Counterclaim } from "@/lib/demand-counterclaim";
import type { ProcessKind } from "@/lib/demand-analysis";

const LEVEL = { alerta: "border-red-200 bg-red-50 text-red-800", aviso: "border-amber-200 bg-amber-50 text-amber-900" } as const;

/** Contrademanda opcional: se guarda sola y se incluye en el escrito al pulsar «Redactar la contestación». */
export function CounterclaimPanel({ id, initial, process, save }: { id: number; initial: Counterclaim; process: ProcessKind; save: (id: number, json: string) => Promise<{ ok: boolean; error?: string }> }) {
  const [c, setC] = useState<Counterclaim>(initial);
  const [status, setStatus] = useState<"" | "guardando" | "guardado" | "error">("");
  const first = useRef(true);
  const warnings = useMemo(() => counterclaimWarnings(process, c), [process, c]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setStatus("guardando");
    const t = setTimeout(async () => {
      const r = await save(id, JSON.stringify(c));
      setStatus(r.ok ? "guardado" : "error");
    }, 700);
    return () => clearTimeout(t);
  }, [c, id, save]);
  const set = (k: keyof Counterclaim) => (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => setC((p) => ({ ...p, [k]: e.target.value }));
  return (
    <section className="card card-pad mt-6" aria-labelledby="contrademanda" data-testid="contrademanda">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="contrademanda" className="font-semibold">Contrademanda (reconvención) <span className="font-normal text-ink-500">· opcional</span></h2>
        <span className="text-xs text-ink-500" aria-live="polite" data-testid="contrademanda-estado">
          {status === "guardando" ? "Guardando…" : status === "guardado" ? "Guardado" : status === "error" ? "No se pudo guardar" : ""}
        </span>
      </div>
      <label className="mt-3 flex items-start gap-2">
        <input type="checkbox" checked={c.enabled} onChange={(e) => setC((p) => ({ ...p, enabled: e.target.checked }))} className="mt-1" data-testid="contrademanda-activar" />
        <span>Quiero reconvenir en este mismo escrito. Se agrega al final de la contestación como una sección aparte, lista para revisar.</span>
      </label>
      {c.enabled && (
        <div className="mt-4 space-y-4">
          <label className="block"><span className="label">Hechos de la contrademanda (uno por línea, en orden)</span>
            <textarea className="input min-h-28" value={c.facts} onChange={set("facts")} data-testid="contra-hechos" /></label>
          <label className="block"><span className="label">Pretensiones (una por línea)</span>
            <textarea className="input min-h-20" value={c.claims} onChange={set("claims")} data-testid="contra-pretensiones" /></label>
          <label className="block"><span className="label">Estimación justificada en colones</span>
            <input className="input" value={c.estimate} onChange={set("estimate")} placeholder="Por ejemplo: ₡1.500.000, que corresponde a…" data-testid="contra-estimacion" /></label>
          <label className="block"><span className="label">Prueba de la contrademanda (un medio por línea)</span>
            <textarea className="input min-h-20" value={c.evidence} onChange={set("evidence")} data-testid="contra-prueba" /></label>
          {warnings.length > 0 && (
            <ul className="space-y-2" data-testid="contra-avisos">
              {warnings.map((w, i) => (
                <li key={i} className={`rounded-md border px-3 py-2 text-sm ${LEVEL[w.level]}`}>{w.level === "alerta" ? "⚠ " : "! "}{w.text}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
