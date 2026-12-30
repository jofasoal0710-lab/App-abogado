"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/lib/actions";
import type { Block, Field, Values } from "@/lib/forms/engine";
import { getTemplate } from "@/lib/forms/templates";
import type { FieldIssues } from "@/lib/spellcheck";
import { OpenExplorerButton } from "../normativa/explorador";
import { PreviewDialog, SpellingPanel } from "./form-tools";
import { checkSpellingAction, improveWithAiAction } from "./tools-actions";

/**
 * Campos de un formulario. Enter NO envía (solo el botón): así no se genera un escrito a medias por
 * error. Los campos van sin texto de ejemplo dentro; las indicaciones van debajo, en pequeño.
 * Herramientas: añadir artículos de ley al fundamento de derecho, vista previa y revisión ortográfica.
 */
const AI_FIELD_NAMES = new Set(["hechos", "pruebaDocumental", "pruebas"]);

/**
 * «Mejorar con IA» (solo si el despacho la activó): la persona escribe la idea base de cada hecho y la IA la redacta en lenguaje de
 * demanda. Es una PROPUESTA aparte: no cambia el texto hasta que la persona elige reemplazar o agregar. Los nombres de las partes no
 * salen de la app (se ocultan antes de enviar).
 */
function AiAssist({ fieldName, getText, getNames, templateKey, onApply }: { fieldName: string; getText: () => string; getNames: () => string[]; templateKey: string; onApply: (lines: string[], mode: "reemplazar" | "agregar") => void }) {
  const [busy, startBusy] = useTransition();
  const [proposal, setProposal] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    setError(null);
    setProposal(null);
    startBusy(async () => {
      const r = await improveWithAiAction({ templateKey, field: fieldName, text: getText(), names: getNames() });
      if (r.ok) setProposal(r.lines);
      else setError(r.error);
    });
  };
  return (
    <div className="mt-2" data-testid={`ia-${fieldName}`}>
      <button type="button" className="btn-secondary btn-sm" onClick={run} disabled={busy} aria-describedby={`ia-nota-${fieldName}`}>
        {busy ? "Redactando…" : "✨ Mejorar con IA"}
      </button>
      <span id={`ia-nota-${fieldName}`} className="hint ml-2">Escribe la idea de cada línea; la IA la redacta y tú decides si la usas. Los nombres de las partes no salen de la app.</span>
      {error && (
        <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {proposal && (
        <div role="region" aria-label="Propuesta de la IA" className="mt-2 rounded-lg border border-brand-200 bg-brand-50 p-3 dark:border-brand-500/40 dark:bg-brand-500/10" data-testid="ia-propuesta">
          <p className="text-sm font-medium text-ink-900">Propuesta de la IA (borrador: revísala antes de usarla)</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink-800">
            {proposal.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={() => { onApply(proposal, "reemplazar"); setProposal(null); }}>
              Reemplazar mi texto
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { onApply(proposal, "agregar"); setProposal(null); }}>
              Agregar al final
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setProposal(null)}>
              Descartar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function WritingForm({
  action,
  templateKey,
  fields,
  values,
  title,
  submitLabel,
  cancelHref,
  aiEnabled = false,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  templateKey: string;
  fields: Field[];
  values: Values;
  title: string;
  submitLabel: string;
  cancelHref: string;
  aiEnabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<Block[] | null>(null);
  const [spelling, setSpelling] = useState<FieldIssues[] | null>(null);
  const [checking, startCheck] = useTransition();

  const element = (name: string) => formRef.current?.elements.namedItem(`f_${name}`) as HTMLInputElement | HTMLTextAreaElement | null;
  const currentValues = (): Values => Object.fromEntries(fields.map((f) => [f.name, element(f.name)?.value ?? ""]));

  const appendTo = (name: string, text: string) => {
    const el = element(name);
    if (!el) return;
    el.value = el.value.trim() ? `${el.value.replace(/\s+$/, "")}\n${text}` : text;
    el.focus();
  };
  const replaceIn = (name: string, word: string, replacement: string) => {
    const el = element(name);
    if (!el) return;
    const i = el.value.indexOf(word);
    if (i >= 0) el.value = el.value.slice(0, i) + replacement + el.value.slice(i + word.length);
  };

  return (
    <form
      ref={formRef}
      action={formAction}
      onKeyDown={(e) => {
        const el = e.target as HTMLElement;
        if (e.key === "Enter" && el.tagName === "INPUT") e.preventDefault();
      }}
      className="space-y-5"
    >
      <div className="card card-pad">
        <label className="block">
          <span className="label">Título del documento</span>
          <input className="input" name="title" defaultValue={title} maxLength={200} />
          <span className="hint block">Para reconocerlo en la lista del expediente.</span>
        </label>
      </div>

      <div className="card card-pad grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const wide = f.type === "textarea" || f.type === "list";
          return (
            <div key={f.name} className={wide ? "sm:col-span-2" : ""}>
              <label className="block">
                <span className="label">
                  {f.label}
                  {f.required && <span className="text-red-700"> *</span>}
                </span>
                {wide ? (
                  <textarea
                    className={`input ${f.name === "hechos" ? "min-h-72" : "min-h-32"} leading-relaxed`}
                    name={`f_${f.name}`}
                    defaultValue={values[f.name] ?? ""}
                    spellCheck
                    lang="es"
                  />
                ) : f.type === "select" ? (
                  <select className="input" name={`f_${f.name}`} defaultValue={values[f.name] ?? ""}>
                    <option value="">{f.required ? "Elige…" : "Sin indicar"}</option>
                    {(f.options ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                    {/* Un valor guardado antes (texto libre) se conserva aunque ya no esté en la lista. */}
                    {values[f.name] && !(f.options ?? []).some((o) => o.value === values[f.name]) && <option value={values[f.name]}>{values[f.name]}</option>}
                  </select>
                ) : (
                  <input className="input" type={f.type === "date" ? "date" : "text"} name={`f_${f.name}`} defaultValue={values[f.name] ?? ""} spellCheck lang="es" />
                )}
                {f.hint && <span className="hint block">{f.hint}</span>}
                {f.auto && !f.hint && <span className="hint block">Se rellena con los datos del expediente; puedes cambiarlo.</span>}
              </label>
              {aiEnabled && AI_FIELD_NAMES.has(f.name) && (
                <AiAssist
                  fieldName={f.name}
                  getText={() => element(f.name)?.value ?? ""}
                  getNames={() => fields.filter((x) => x.type === "text" && (values[x.name] || element(x.name)?.value)).map((x) => element(x.name)?.value ?? "").filter((v) => v.trim().length >= 3 && v.length <= 120 && !/^\d{4}-\d{2}-\d{2}$/.test(v))}
                  templateKey={templateKey}
                  onApply={(lines, mode) => {
                    const el = element(f.name);
                    if (!el) return;
                    const text = lines.join("\n");
                    el.value = mode === "reemplazar" || !el.value.trim() ? text : `${el.value.replace(/\s+$/, "")}\n${text}`;
                    el.focus();
                  }}
                />
              )}
              {f.name === "derecho" && (
                <OpenExplorerButton context={{ kind: "writing", onInsert: (t) => appendTo(f.name, t) }} label="+ Buscar y agregar artículos de ley" className="btn-secondary btn-sm mt-2" />
              )}
            </div>
          );
        })}
      </div>

      {spelling && <SpellingPanel results={spelling} onFix={replaceIn} onClose={() => setSpelling(null)} />}

      {state?.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <div className="no-print flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Generando…" : submitLabel}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            const tpl = getTemplate(templateKey);
            if (tpl) setPreview(tpl.render(currentValues()));
          }}
        >
          Vista previa
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={checking}
          onClick={() => {
            const payload = fields.filter((f) => f.type !== "date" && f.type !== "select").map((f) => ({ field: f.name, label: f.label, text: element(f.name)?.value ?? "" }));
            startCheck(async () => setSpelling(await checkSpellingAction(payload)));
          }}
        >
          {checking ? "Revisando…" : "Revisar ortografía"}
        </button>
        <Link href={cancelHref} className="btn-secondary">
          Cancelar
        </Link>
      </div>
      {preview && <PreviewDialog blocks={preview} onClose={() => setPreview(null)} />}
    </form>
  );
}
