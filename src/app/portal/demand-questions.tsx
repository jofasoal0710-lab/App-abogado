"use client";

import { useState, useTransition } from "react";
import { portalDemandAnswersAction, type PortalFormState } from "./actions";
import { NOTE_MAX, STANCE_LABELS, type ClientAnswers, type ClientStance } from "@/lib/demand-client-answers";

export type PortalFact = { n: number; text: string };

/** Cuestionario por hecho de la demanda: cierto, falso, parcial o no sé, con una explicación opcional. */
export function DemandQuestions({ analysisId, facts, initial }: { analysisId: number; facts: PortalFact[]; initial: ClientAnswers }) {
  const [stance, setStance] = useState<Record<string, ClientStance | undefined>>(() => Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, v.stance])));
  const [note, setNote] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, v.note])));
  const [state, setState] = useState<PortalFormState>();
  const [pending, start] = useTransition();
  const done = facts.filter((f) => stance[String(f.n)]).length;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: Record<string, { stance: ClientStance; note: string }> = {};
    for (const f of facts) {
      const st = stance[String(f.n)];
      if (st) payload[String(f.n)] = { stance: st, note: note[String(f.n)] ?? "" };
    }
    const fd = new FormData();
    fd.set("answers", JSON.stringify(payload));
    start(async () => setState(await portalDemandAnswersAction(analysisId, undefined, fd)));
  }

  return (
    <form onSubmit={submit} className="space-y-4" data-testid={`form-demanda-${analysisId}`}>
      <p className="text-sm text-ink-600">Respondidos: <b data-testid="respondidos">{done}</b> de {facts.length}. Puedes dejar algunos para después.</p>
      <ol className="space-y-4">
        {facts.map((f) => {
          const k = String(f.n);
          return (
            <li key={f.n} className="rounded-lg border border-ink-200 p-4" data-testid={`hecho-${f.n}`}>
              <p className="text-sm"><b>Hecho {f.n}.</b> {f.text}</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2" role="radiogroup" aria-label={`Hecho ${f.n}`}>
                {(Object.keys(STANCE_LABELS) as ClientStance[]).map((st) => (
                  <label key={st} className="inline-flex items-center gap-2 text-sm">
                    <input type="radio" name={`h${analysisId}-${f.n}`} value={st} checked={stance[k] === st} onChange={() => setStance((p) => ({ ...p, [k]: st }))} />
                    {STANCE_LABELS[st]}
                  </label>
                ))}
              </div>
              <label className="mt-3 block">
                <span className="label">Explicación (opcional)</span>
                <textarea className="input min-h-16" maxLength={NOTE_MAX} value={note[k] ?? ""} onChange={(e) => setNote((p) => ({ ...p, [k]: e.target.value }))} placeholder="Cuéntanos qué pasó en realidad, con fechas si las recuerdas" />
              </label>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>{pending ? "Enviando…" : "Enviar mis respuestas"}</button>
        {state?.ok && <p role="status" className="text-sm text-emerald-800">{state.ok}</p>}
        {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}
