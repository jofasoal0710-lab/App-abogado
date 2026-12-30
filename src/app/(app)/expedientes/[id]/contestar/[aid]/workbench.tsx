"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { procedureDeadline } from "@/lib/calculators";
import { EVIDENCE_LABELS, FACT_ANSWERS, PROCESSES, answerReview, defensesFor, type Answers, type DemandAnalysis, type FactAnswer, type ProcessKind } from "@/lib/demand-analysis";
import type { ActionState } from "@/lib/actions";
import { insertAt } from "@/lib/writing-phrases";
import type { TextIssue } from "@/lib/text-rules";
import { WritingHelp, type HelpField } from "./writing-help";
import { CONTROVERSY_LABELS, NATURE_LABELS, STANCE_LABELS, type ClaimChoice, type ClaimStance, type Controversy, type Nature, type PointByPoint } from "@/lib/demand-points";

type Props = {
  id: number;
  analysis: DemandAnalysis;
  points: PointByPoint;
  initial: Answers;
  save: (id: number, json: string) => Promise<{ ok: boolean; error?: string; savedAt?: string }>;
  generate: (id: number) => Promise<void>;
  addDeadline: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  hasEvent: boolean;
  today: string;
  /** Escrito ya redactado (para descargarlo en Word). */
  writingId: number | null;
  check: (fields: { field: string; label: string; text: string }[]) => Promise<{ field: string; label: string; issues: TextIssue[] }[]>;
};

const ANSWER_STYLE: Record<FactAnswer, string> = {
  admito: "border-emerald-500 bg-emerald-50 text-emerald-800",
  variantes: "border-amber-500 bg-amber-50 text-amber-900",
  rechazo: "border-red-500 bg-red-50 text-red-800",
  desconozco: "border-ink-500 bg-ink-100 text-ink-800",
  no_hecho: "border-brand-500 bg-brand-50 text-brand-900",
};

const CONTROVERSY_STYLE: Record<Controversy, string> = {
  sin_controversia: "bg-emerald-100 text-emerald-800",
  confirmar: "bg-sky-100 text-sky-800",
  parcial: "bg-amber-100 text-amber-900",
  controvertido: "bg-red-100 text-red-800",
  no_es_hecho: "bg-brand-100 text-brand-900",
};
const NATURE_STYLE: Record<Nature, string> = {
  registral: "border-emerald-300 text-emerald-800",
  menores: "border-emerald-300 text-emerald-800",
  juridico: "border-brand-300 text-brand-800",
  valorativo: "border-amber-300 text-amber-900",
  imputacion: "border-red-300 text-red-800",
  patrimonial: "border-violet-300 text-violet-800",
  convivencia: "border-sky-300 text-sky-800",
  propio_actor: "border-ink-300 text-ink-700",
  neutro: "border-ink-200 text-ink-600",
};
const STANCE_STYLE: Record<ClaimStance, string> = {
  favorable: "bg-emerald-100 text-emerald-800",
  neutral: "bg-ink-100 text-ink-700",
  desfavorable: "bg-red-100 text-red-800",
  revisar: "bg-amber-100 text-amber-900",
};
const CLAIM_CHOICES: Record<ClaimChoice, string> = { opongo: "Me opongo", parcial: "Me opongo en parte", allano: "Me allano" };
const choiceOf = (c: { allanamiento?: boolean; parcial?: boolean }): ClaimChoice => (c.allanamiento ? "allano" : c.parcial ? "parcial" : "opongo");

const fmt = (iso: string) => iso.split("-").reverse().join("/");

/** Mesa de trabajo de la contestación: hecho por hecho, pretensiones, prueba, excepciones. Se guarda sola. */
export function Workbench({ id, analysis, points, initial, save, generate, addDeadline, hasEvent, today, writingId, check }: Props) {
  const [ans, setAns] = useState<Answers>(initial);
  const [status, setStatus] = useState<"idle" | "pending" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(ans);
  useEffect(() => {
    latest.current = ans;
  }, [ans]);

  const kind: ProcessKind = ans.process ?? analysis.process;
  const proc = PROCESSES[kind];
  const defenses = useMemo(() => defensesFor(kind), [kind]);
  const done = analysis.facts.filter((f) => ans.facts[String(f.n)]?.a).length;
  const deadline = (() => {
    if (!ans.notifiedOn) return null;
    try {
      return procedureDeadline({ notified: ans.notifiedOn, amount: proc.days, unit: "dias" });
    } catch {
      return null;
    }
  })();
  const daysLeft = deadline ? Math.round((Date.parse(deadline.due) - Date.parse(today)) / 86_400_000) : null;

  const saveNow = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    setStatus("saving");
    const r = await save(id, JSON.stringify(latest.current));
    if (r.ok) {
      setStatus("saved");
      setSavedAt(new Date(r.savedAt!).toLocaleTimeString("es-CR", { hour: "2-digit", minute: "2-digit" }));
    } else setStatus("error");
    return r.ok;
  }, [id, save]);

  const update = (fn: (a: Answers) => Answers) => {
    setAns((prev) => fn(structuredClone(prev)));
    setStatus("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), 1200);
  };
  // Al salir con cambios sin guardar, se avisa.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (status === "pending" || status === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  const setFact = (n: number, patch: { a?: FactAnswer; why?: string }) => update((a) => ({ ...a, facts: { ...a.facts, [n]: { ...a.facts[n], ...patch } } }));
  const setClaim = (n: number, patch: { allanamiento?: boolean; parcial?: boolean; why?: string }) => update((a) => ({ ...a, claims: { ...a.claims, [n]: { ...a.claims[n], ...patch } } }));
  const factPoint = new Map(points.facts.map((p) => [p.n, p]));
  const claimPoint = new Map(points.claims.map((p) => [p.n, p]));
  const evidencePoint = new Map(points.evidence.map((p) => [p.n, p]));
  /** Sustituir un texto ya escrito pide confirmación. */
  const replaceOk = (current: string | undefined, next: string) => !current?.trim() || current.trim() === next.trim() || window.confirm("Esto sustituye lo que ya escribiste. ¿Continuar?");
  /* ---------- Ayuda para escribir: campos, cursor e inserciones ---------- */
  const [helpOpen, setHelpOpen] = useState(false);
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const defenseLabel = (k: string) => defenses.find((d) => d.key === k)?.label ?? k;
  const labelOf = (fid: string) => {
    const [kind, key] = fid.split(":");
    return kind === "fact" ? `Hecho ${key}` : kind === "claim" ? `Pretensión ${key}` : kind === "evidence" ? `Prueba ${key} de la actora` : kind === "defense" ? `Excepción: ${defenseLabel(key)}` : kind === "own" ? "Tu prueba" : kind === "grounds" ? "Fundamentos de derecho" : "Posición sobre la estimación";
  };
  const getText = (a: Answers, fid: string): string => {
    const [kind, key] = fid.split(":");
    if (kind === "fact") return a.facts[key]?.why ?? "";
    if (kind === "claim") return a.claims[key]?.why ?? "";
    if (kind === "evidence") return a.evidence[key]?.objection ?? "";
    if (kind === "defense") return a.defenses[key]?.why ?? "";
    if (kind === "own") return a.ownEvidence;
    if (kind === "grounds") return a.legalGrounds;
    return a.estimatePosition;
  };
  const setText = (fid: string, text: string) => {
    const [kind, key] = fid.split(":");
    update((a) => {
      if (kind === "fact") a.facts[key] = { ...a.facts[key], why: text };
      else if (kind === "claim") a.claims[key] = { ...a.claims[key], why: text };
      else if (kind === "evidence") a.evidence[key] = { objection: text };
      else if (kind === "defense") a.defenses[key] = { ...a.defenses[key], why: text };
      else if (kind === "own") a.ownEvidence = text;
      else if (kind === "grounds") a.legalGrounds = text;
      else a.estimatePosition = text;
      return a;
    });
  };
  const fieldProps = (fid: string) => ({ "data-field": fid, onFocus: () => setTarget({ id: fid, label: labelOf(fid) }) });
  const elOf = (fid: string) => document.querySelector<HTMLTextAreaElement>(`textarea[data-field="${fid}"]`);
  const select = (fid: string, start: number, end: number) =>
    requestAnimationFrame(() => {
      const el = elOf(fid);
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  const helpFields: HelpField[] = [
    ...analysis.facts.filter((f) => ans.facts[String(f.n)]?.a).map((f) => `fact:${f.n}`),
    ...analysis.claims.map((c) => `claim:${c.n}`),
    "estimate",
    ...defenses.filter((d) => ans.defenses[d.key]?.on).map((d) => `defense:${d.key}`),
    ...analysis.evidence.map((e) => `evidence:${e.n}`),
    "own",
    "grounds",
  ].map((fid) => ({ id: fid, label: labelOf(fid), text: getText(ans, fid) }));
  const insertPhrase = (text: string) => {
    if (!target) return;
    const el = elOf(target.id);
    const cur = getText(latest.current, target.id);
    const start = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? cur.length;
    const r = insertAt(cur, start, end, text);
    setText(target.id, r.value);
    // Si el texto insertado trae un [PENDIENTE], queda seleccionado para escribir encima.
    const p = r.value.indexOf("[PENDIENTE", r.caret - text.length);
    if (p >= 0 && p < r.caret) select(target.id, p, r.value.indexOf("]", p) + 1);
    else select(target.id, r.caret, r.caret);
  };
  const replaceAt = (fid: string, index: number, from: string, to: string) => {
    const cur = getText(latest.current, fid);
    const at = cur.slice(index, index + from.length) === from ? index : cur.indexOf(from);
    if (at < 0) return;
    setText(fid, cur.slice(0, at) + to + cur.slice(at + from.length));
  };

  const pendingFacts = points.facts.filter((p) => !ans.facts[String(p.n)]?.a).length;
  const pendingClaims = points.claims.filter((p) => !ans.claims[String(p.n)]?.why?.trim() && !ans.claims[String(p.n)]?.allanamiento).length;
  const applyRecommended = () =>
    update((a) => {
      for (const p of points.facts) {
        const o = p.options.find((x) => x.recommended);
        if (o && !a.facts[String(p.n)]?.a) a.facts[String(p.n)] = { a: o.a, why: o.why };
      }
      for (const p of points.claims) {
        const o = p.options.find((x) => x.recommended);
        const cur = a.claims[String(p.n)];
        if (o && !cur?.why?.trim() && !cur?.allanamiento) a.claims[String(p.n)] = { allanamiento: o.choice === "allano", parcial: o.choice === "parcial", why: o.why };
      }
      return a;
    });

  return (
    <div className="space-y-6">
      {/* Barra de avance, siempre visible al bajar. */}
      <div className="card sticky top-2 z-20 px-4 py-2 shadow-md">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-40 flex-1">
            <div className="flex justify-between text-xs font-medium text-ink-600">
              <span>
                {done} de {analysis.facts.length} hechos respondidos
              </span>
              <span aria-live="polite">{status === "saving" ? "Guardando…" : status === "pending" ? "Cambios sin guardar" : status === "error" ? "No se pudo guardar" : savedAt ? `Guardado ${savedAt}` : ""}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-200" role="progressbar" aria-valuemin={0} aria-valuemax={analysis.facts.length} aria-valuenow={done} aria-label="Hechos respondidos">
              <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${analysis.facts.length ? (done / analysis.facts.length) * 100 : 0}%` }} />
            </div>
          </div>
          <button type="button" className="btn-secondary" onClick={() => setHelpOpen((v) => !v)} aria-expanded={helpOpen} data-testid="abrir-ayuda-escribir">
            ✍ Ayuda para escribir
          </button>
          {writingId && (
            <a href={`/api/escritos/${writingId}/doc`} download className="btn-secondary" title="Descarga la última versión redactada. Si cambiaste respuestas, pulsa antes «Redactar la contestación».">
              Descargar Word
            </a>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={generating}
            onClick={async () => {
              setGenerating(true);
              if (await saveNow()) await generate(id);
              setGenerating(false);
            }}
          >
            {generating ? "Redactando…" : writingId ? "Actualizar la contestación" : "Redactar la contestación"}
          </button>
        </div>
      </div>
      <WritingHelp
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        fields={helpFields}
        target={target}
        female={points.clientRole.female}
        onInsert={insertPhrase}
        onGo={(fid, index, length) => select(fid, index, index + length)}
        onReplace={replaceAt}
        check={check}
      />

      <section className="card card-pad" aria-labelledby="plazo">
        <h2 id="plazo" className="font-semibold">Tipo de proceso y plazo para contestar</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="label">Tipo de proceso</span>
            <select className="input" value={kind} onChange={(e) => update((a) => ({ ...a, process: e.target.value as ProcessKind }))}>
              {(Object.keys(PROCESSES) as ProcessKind[]).map((k) => (
                <option key={k} value={k}>
                  {PROCESSES[k].label}
                </option>
              ))}
            </select>
            <span className="hint block">Detectado por: «{analysis.processWhy}». Cámbialo si no es correcto.</span>
          </label>
          <label className="block">
            <span className="label">Fecha de notificación de {proc.from ?? "la demanda"}</span>
            <input className="input" type="date" value={ans.notifiedOn} max={today} onChange={(e) => update((a) => ({ ...a, notifiedOn: e.target.value }))} />
          </label>
          <div className="rounded-lg bg-ink-50 p-3 text-sm">
            {deadline ? (
              <>
                <p className="text-ink-600">Vence el</p>
                <p className={`text-lg font-semibold ${daysLeft !== null && daysLeft <= 3 ? "text-red-700" : "text-ink-900"}`}>{fmt(deadline.due)}</p>
                <p className="text-xs text-ink-500">{daysLeft !== null && (daysLeft < 0 ? "Plazo vencido" : daysLeft === 0 ? "Vence hoy" : `Faltan ${daysLeft} día${daysLeft === 1 ? "" : "s"} naturales`)} · {proc.days} días hábiles ({proc.ref})</p>
              </>
            ) : (
              <p className="text-ink-600">Indica la fecha de notificación para calcular el vencimiento ({proc.days} días hábiles, {proc.ref}).</p>
            )}
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-700">{proc.rule}</p>
        {ans.notifiedOn && (
          <ActionForm action={addDeadline} className="mt-3">
            <input type="hidden" name="notifiedOn" value={ans.notifiedOn} />
            <SubmitButton className="btn-secondary btn-sm" pendingText="Añadiendo…">
              {hasEvent ? "Actualizar el plazo en el Control de plazos" : "Añadir el plazo al Control de plazos"}
            </SubmitButton>
          </ActionForm>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="hechos">
        <div>
          <h2 id="hechos" className="font-serif text-xl font-semibold">1. Los hechos</h2>
          <p className="text-sm text-ink-600">Responde cada hecho en el mismo orden de la demanda. Explica tus razones: en la contestación deben ir «de forma razonada».</p>
        </div>
        {analysis.facts.length > 0 && (
          <div className="card card-pad" data-testid="resumen-controversia">
            <h3 className="font-semibold">Análisis punto por punto</h3>
            <p className="mt-1 text-sm text-ink-600">Dividí cada hecho en sus afirmaciones y estimé si hay controversia. En cada hecho tienes respuestas ya redactadas: elige una con «Usar esta respuesta» y complétala.</p>
            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              {(Object.keys(CONTROVERSY_LABELS) as Controversy[])
                .filter((k) => points.summary[k].length)
                .map((k) => (
                  <li key={k} className={`rounded-full px-3 py-1 font-medium ${CONTROVERSY_STYLE[k]}`} title={CONTROVERSY_LABELS[k].help}>
                    {CONTROVERSY_LABELS[k].label}:{" "}
                    {points.summary[k].map((n, i) => (
                      <span key={n}>
                        {i > 0 && ", "}
                        <a href={`#h${n}`} className="underline decoration-dotted">
                          {n}
                        </a>
                      </span>
                    ))}
                  </li>
                ))}
            </ul>
            {(pendingFacts > 0 || pendingClaims > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className="btn-secondary btn-sm" onClick={applyRecommended}>
                  Aplicar las respuestas recomendadas a lo que falta ({pendingFacts} hechos, {pendingClaims} pretensiones)
                </button>
                <span className="text-xs text-ink-500">No toca lo que ya respondiste. Revisa después cada [PENDIENTE].</span>
              </div>
            )}
          </div>
        )}
        {analysis.facts.length === 0 && <p className="card card-pad text-sm text-ink-600">No se encontraron hechos numerados. Revisa el texto original al final de la página.</p>}
        {analysis.facts.map((f) => {
          const cur = ans.facts[String(f.n)] ?? {};
          const pt = factPoint.get(f.n);
          return (
            <article key={f.n} className={`card card-pad scroll-mt-20 ${cur.a ? "" : "border-amber-200"}`} aria-labelledby={`h${f.n}`} id={`hecho-${f.n}`} data-testid={`hecho-${f.n}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={`h${f.n}`} className="scroll-mt-20 text-sm font-semibold uppercase tracking-wide text-ink-500">
                  Hecho {f.n}
                  {pt?.title ? <span className="normal-case tracking-normal"> · {pt.title}</span> : null}
                </h3>
                {pt && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CONTROVERSY_STYLE[pt.controversy]}`} title={CONTROVERSY_LABELS[pt.controversy].help} data-testid="controversia">
                    {CONTROVERSY_LABELS[pt.controversy].label}
                  </span>
                )}
              </div>
              <blockquote className="mt-1 border-l-4 border-ink-200 pl-3 text-sm leading-relaxed text-ink-800">{f.text}</blockquote>
              {pt && pt.assertions.length > 1 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-medium text-ink-700">Qué afirma, punto por punto ({pt.assertions.length})</summary>
                  <ol className="mt-2 space-y-1.5">
                    {pt.assertions.map((s, i) => (
                      <li key={i} className="flex flex-col gap-1 sm:flex-row sm:items-start">
                        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-xs font-medium ${NATURE_STYLE[s.nature]}`}>{NATURE_LABELS[s.nature]}</span>
                        <span className="text-ink-700">{s.text}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {pt && pt.hints.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {pt.hints.map((h, i) => (
                    <li key={i} className="flex gap-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-900">
                      <span aria-hidden>!</span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              )}
              {pt && pt.options.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Opciones de respuesta</p>
                  <ul className="mt-1 grid gap-2 lg:grid-cols-2">
                    {pt.options.map((o, i) => {
                      const active = cur.a === o.a && (cur.why ?? "").trim() === o.why.trim();
                      return (
                        <li key={i} className={`flex flex-col rounded-lg border p-2.5 text-sm ${active ? "border-brand-500 bg-brand-50" : o.recommended ? "border-emerald-300" : "border-ink-200"}`}>
                          <p className="font-medium text-ink-900">
                            {o.recommended && <span className="mr-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">Recomendada</span>}
                            {o.label} <span className="font-normal text-ink-500">· {FACT_ANSWERS[o.a]}</span>
                          </p>
                          {o.when && <p className="text-xs text-ink-500">{o.when}</p>}
                          {o.why && <p className="mt-1 line-clamp-4 text-ink-700">{o.why}</p>}
                          <button
                            type="button"
                            className="btn-ghost btn-sm mt-auto self-start"
                            disabled={active}
                            onClick={() => {
                              if (replaceOk(cur.why, o.why)) setFact(f.n, { a: o.a, why: o.why });
                            }}
                          >
                            {active ? "En uso" : "Usar esta respuesta"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <fieldset className="mt-3">
                <legend className="sr-only">Respuesta al hecho {f.n}</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(FACT_ANSWERS) as FactAnswer[]).map((k) => (
                    <label key={k} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium ${cur.a === k ? ANSWER_STYLE[k] : "border-ink-200 text-ink-700 hover:bg-ink-50"}`}>
                      <input type="radio" name={`fact-${f.n}`} value={k} checked={cur.a === k} onChange={() => setFact(f.n, { a: k })} className="sr-only" />
                      {FACT_ANSWERS[k]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {cur.a && (
                <label className="mt-2 block">
                  <span className="sr-only">Razones del hecho {f.n}</span>
                  <textarea
                    {...fieldProps(`fact:${f.n}`)}
                    className={`input ${(cur.why ?? "").length > 300 ? "min-h-40" : "min-h-16"}`}
                    value={cur.why ?? ""}
                    onChange={(e) => setFact(f.n, { why: e.target.value })}
                    placeholder={cur.a === "admito" ? "Opcional: una precisión." : cur.a === "variantes" ? "¿Qué parte es cierta y qué se rectifica?" : cur.a === "rechazo" ? "¿Por qué es inexacto? ¿Qué ocurrió en realidad y con qué prueba?" : cur.a === "no_hecho" ? "Opcional: a qué norma o conclusión se refiere." : "¿Por qué tu cliente no puede saberlo?"}
                  />
                </label>
              )}
            </article>
          );
        })}
      </section>

      <section className="card card-pad space-y-3" aria-labelledby="pretensiones">
        <h2 id="pretensiones" className="font-serif text-xl font-semibold">2. Las pretensiones</h2>
        <p className="text-sm text-ink-600">Por defecto, te opones a todas. Cada pretensión trae una valoración (si te favorece o no) y respuestas redactadas para elegir.</p>
        {analysis.claims.length === 0 && <p className="text-sm text-ink-600">No se encontraron pretensiones numeradas.</p>}
        {analysis.claims.map((c) => {
          const cur = ans.claims[String(c.n)] ?? {};
          const pt = claimPoint.get(c.n);
          const choice = choiceOf(cur);
          return (
            <div key={c.n} className="rounded-lg border border-ink-200 p-3" data-testid={`pretension-${c.n}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink-900">
                  {c.n}. {pt?.topic ?? "Pretensión"}
                </span>
                {pt && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STANCE_STYLE[pt.stance]}`}>{STANCE_LABELS[pt.stance]}</span>}
              </div>
              <p className="mt-1 text-sm text-ink-800">{c.text}</p>
              {pt && pt.hints.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {pt.hints.map((h, i) => (
                    <li key={i} className="rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-900">
                      {h}
                    </li>
                  ))}
                </ul>
              )}
              {pt && (
                <ul className="mt-2 grid gap-2 lg:grid-cols-2">
                  {pt.options.map((o, i) => {
                    const active = choice === o.choice && (cur.why ?? "").trim() === o.why.trim();
                    return (
                      <li key={i} className={`flex flex-col rounded-lg border p-2.5 text-sm ${active ? "border-brand-500 bg-brand-50" : o.recommended ? "border-emerald-300" : "border-ink-200"}`}>
                        <p className="font-medium text-ink-900">
                          {o.recommended && <span className="mr-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">Recomendada</span>}
                          {o.label}
                        </p>
                        {o.when && <p className="text-xs text-ink-500">{o.when}</p>}
                        <p className="mt-1 text-ink-700">{o.why}</p>
                        <button
                          type="button"
                          className="btn-ghost btn-sm mt-auto self-start"
                          disabled={active}
                          onClick={() => {
                            if (replaceOk(cur.why, o.why)) setClaim(c.n, { allanamiento: o.choice === "allano", parcial: o.choice === "parcial", why: o.why });
                          }}
                        >
                          {active ? "En uso" : "Usar esta respuesta"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <fieldset className="mt-2">
                <legend className="sr-only">Postura ante la pretensión {c.n}</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(CLAIM_CHOICES) as ClaimChoice[]).map((k) => (
                    <label key={k} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium ${choice === k ? (k === "allano" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : k === "parcial" ? "border-amber-500 bg-amber-50 text-amber-900" : "border-red-500 bg-red-50 text-red-800") : "border-ink-200 text-ink-700 hover:bg-ink-50"}`}>
                      <input type="radio" name={`claim-${c.n}`} value={k} checked={choice === k} onChange={() => setClaim(c.n, { allanamiento: k === "allano", parcial: k === "parcial" })} className="sr-only" />
                      {CLAIM_CHOICES[k]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <textarea {...fieldProps(`claim:${c.n}`)} className="input mt-2 min-h-12 w-full" aria-label={`Razones sobre la pretensión ${c.n}`} value={cur.why ?? ""} onChange={(e) => setClaim(c.n, { why: e.target.value })} placeholder={choice === "allano" ? "Condiciones del allanamiento (opcional)" : choice === "parcial" ? "Qué aceptas y a qué te opones" : "Motivo de la oposición"} />
            </div>
          );
        })}
        <label className="block">
          <span className="label">
            Posición sobre la estimación {analysis.estimate ? `(la demanda la fija en ${analysis.estimate.text})` : ""}
          </span>
          <textarea {...fieldProps("estimate")} className="input min-h-12" value={ans.estimatePosition} onChange={(e) => update((a) => ({ ...a, estimatePosition: e.target.value }))} placeholder="Por ejemplo: se rechaza por excesiva, al no corresponder a los extremos reclamados." />
        </label>
      </section>

      <section className="card card-pad space-y-3" aria-labelledby="excepciones">
        <h2 id="excepciones" className="font-serif text-xl font-semibold">3. Excepciones</h2>
        <p className="text-sm text-ink-600">Se oponen con la contestación y razonadas. {kind === "ordinario_civil" || kind === "sumario_civil" || kind === "monitorio" ? "Como excepciones procesales solo se admiten las cinco del art. 37.3 CPC." : ""}{kind === "monitorio" ? " La oposición solo se admite por las causales del art. 111.4 (cobro de dinero) o 112.3 (desahucio)." : ""}{kind === "contencioso" ? " Aquí las defensas previas son las del art. 66.1 del CPCA (la de incompetencia de jurisdicción la resuelve el juez tramitador al instante; las demás se reservan para la audiencia preliminar)." : ""}{PROCESSES[kind].opposition ? ` El escrito que se genera es una oposición a ${PROCESSES[kind].opposition}, no una contestación.` : ""}</p>
        {(["procesal", "material"] as const).map((group) => (
          <div key={group}>
            <h3 className="text-sm font-semibold text-ink-700">{group === "procesal" ? "Procesales" : "De fondo"}</h3>
            {defenses.filter((d) => d.kind === group).length === 0 && <p className="text-sm text-ink-500">—</p>}
            <ul className="mt-1 space-y-2">
              {defenses
                .filter((d) => d.kind === group)
                .map((d) => {
                  const cur = ans.defenses[d.key] ?? {};
                  return (
                    <li key={d.key} className="rounded-lg border border-ink-200 p-2.5">
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!cur.on} onChange={(e) => update((a) => ({ ...a, defenses: { ...a.defenses, [d.key]: { ...a.defenses[d.key], on: e.target.checked } } }))} />
                        <span>
                          <span className="font-medium">{d.label}</span>
                          {d.ref && <span className="ml-1 text-xs text-ink-500">({d.ref})</span>}
                          <span className="block text-xs text-ink-500">{d.hint}</span>
                        </span>
                      </label>
                      {cur.on && <textarea {...fieldProps(`defense:${d.key}`)} aria-label={`Razones de la excepción: ${d.label}`} className="input mt-2 min-h-14" value={cur.why ?? ""} onChange={(e) => update((a) => ({ ...a, defenses: { ...a.defenses, [d.key]: { ...a.defenses[d.key], why: e.target.value } } }))} placeholder="Razona la excepción: hechos en que se funda y prueba." />}
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </section>

      <section className="card card-pad space-y-3" aria-labelledby="prueba-actor">
        <h2 id="prueba-actor" className="font-serif text-xl font-semibold">4. La prueba de la parte actora</h2>
        {analysis.evidence.length === 0 && <p className="text-sm text-ink-600">No se encontró la sección de prueba.</p>}
        {analysis.evidence.map((e) => (
          <div key={e.n} className="rounded-lg border border-ink-200 p-3">
            <p className="text-sm text-ink-800">
              <span className="badge-gray mr-1">{EVIDENCE_LABELS[e.kind]}</span> {e.text}
            </p>
            {evidencePoint.get(e.n)?.hints.map((h, i) => (
              <div key={i} className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900">
                <span className="flex-1">{h.text}</span>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    const prev = ans.evidence[String(e.n)]?.objection ?? "";
                    if (prev.includes(h.objection)) return;
                    update((a) => ({ ...a, evidence: { ...a.evidence, [e.n]: { objection: [prev.trim(), h.objection].filter(Boolean).join(" ") } } }));
                  }}
                >
                  Añadir como objeción
                </button>
              </div>
            ))}
            <textarea {...fieldProps(`evidence:${e.n}`)} aria-label={`Objeción a la prueba ${e.n} de la parte actora`} className="input mt-2 min-h-12" value={ans.evidence[String(e.n)]?.objection ?? ""} onChange={(ev) => update((a) => ({ ...a, evidence: { ...a.evidence, [e.n]: { objection: ev.target.value } } }))} placeholder="Opcional: objeción (impertinente, innecesaria, copia sin certificar…)" />
          </div>
        ))}
      </section>

      <section className="card card-pad space-y-3" aria-labelledby="mi-prueba">
        <h2 id="mi-prueba" className="font-serif text-xl font-semibold">5. Tu prueba y el derecho</h2>
        <label className="block">
          <span className="label">Prueba que ofreces (una por línea)</span>
          <textarea {...fieldProps("own")} className="input min-h-28" value={ans.ownEvidence} onChange={(e) => update((a) => ({ ...a, ownEvidence: e.target.value }))} placeholder={"Documental: carta de renuncia del 14 de agosto de 2025.\nTestimonial: Pedro Rojas, administrador del local."} />
        </label>
        <label className="block">
          <span className="label">Fundamentos de derecho</span>
          <textarea {...fieldProps("grounds")} className="input min-h-24" value={ans.legalGrounds} onChange={(e) => update((a) => ({ ...a, legalGrounds: e.target.value }))} placeholder="Si lo dejas vacío, se usan las normas citadas en el expediente (pestaña Normativa)." />
        </label>
      </section>

      {(() => {
        const review = answerReview(analysis, ans);
        return (
          <section className="card card-pad" aria-labelledby="repaso" data-testid="repaso">
            <h2 id="repaso" className="font-serif text-lg font-semibold">Repaso antes de redactar</h2>
            {review.length === 0 ? (
              <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-300">Todo respondido: el escrito saldrá sin [PENDIENTE].</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {review.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={r.level === "falta" ? "badge-red" : "badge-amber"}>{r.level === "falta" ? "Falta" : "Revisa"}</span>
                    <span className="text-ink-800">{r.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })()}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={generating}
          onClick={async () => {
            setGenerating(true);
            if (await saveNow()) await generate(id);
            setGenerating(false);
          }}
        >
          {generating ? "Redactando…" : writingId ? "Actualizar la contestación" : "Redactar la contestación"}
        </button>
        <button type="button" className="btn-secondary" onClick={() => void saveNow()}>
          Guardar
        </button>
        <span className="text-sm text-ink-500">Lo que quede sin responder sale marcado como [PENDIENTE] en el escrito. La contestación se guarda en la pestaña «Escritos» del expediente; desde ella la descargas en Word (.docx) lista para firmar y presentar.</span>
      </div>
      <p className="text-xs text-ink-500">
        ¿Necesitas calcular algo? <Link className="link" href="/herramientas">Herramientas</Link> (liquidación laboral, prescripción, plazos).
      </p>
    </div>
  );
}
