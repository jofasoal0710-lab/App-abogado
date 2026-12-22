"use client";

import { useActionState, useRef, useState } from "react";
import { TEMPLATES, fillTemplate, sampleVars, type TemplateDef } from "@/lib/message-templates-core";
import { resetTemplateAction, saveTemplateAction, type TemplateState } from "./actions";

export function TemplateEditor({ def, custom }: { def: TemplateDef; custom: string | null }) {
  const [text, setText] = useState(custom ?? def.defaultText);
  const ref = useRef<HTMLTextAreaElement>(null);
  const [saveState, save, saving] = useActionState(saveTemplateAction.bind(null, def.key), {} as TemplateState);
  const [resetState, reset, resetting] = useActionState(
    async (prev: TemplateState) => {
      const r = await resetTemplateAction(def.key, prev);
      if (r.ok) setText(def.defaultText);
      return r;
    },
    {} as TemplateState,
  );
  const insert = (name: string) => {
    const el = ref.current;
    const tag = `{${name}}`;
    if (!el) return setText((t) => t + tag);
    const a = el.selectionStart ?? text.length;
    const b = el.selectionEnd ?? text.length;
    setText(text.slice(0, a) + tag + text.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + tag.length, a + tag.length);
    });
  };
  const preview = fillTemplate(text, sampleVars(def.key));
  const msg = saveState.error ? { e: saveState.error } : resetState.ok ? { o: resetState.ok } : saveState.ok ? { o: saveState.ok } : resetState.error ? { e: resetState.error } : null;
  return (
    <section className="card card-pad" aria-labelledby={`t-${def.key}`} data-testid="plantilla">
      <h2 id={`t-${def.key}`} className="font-serif text-lg font-semibold">{def.title}</h2>
      <p className="text-xs text-ink-600">Se usa en: {def.where}. {custom ? <span className="badge-blue">Texto propio</span> : <span className="badge-gray">Texto original</span>}</p>
      <form action={save} className="mt-3 space-y-3">
        <label className="label" htmlFor={`b-${def.key}`}>Texto del mensaje</label>
        <textarea id={`b-${def.key}`} ref={ref} name="body" rows={9} className="input text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} data-testid="plantilla-texto" />
        <div>
          <p className="text-xs font-medium text-ink-700">Campos que puedes usar (toca uno para ponerlo donde está el cursor):</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {def.vars.map((v) => (
              <button key={v.name} type="button" className="btn-secondary btn-sm" title={v.hint} onClick={() => insert(v.name)}>
                {`{${v.name}}`}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-lg bg-ink-50 p-3">
          <p className="text-xs font-medium text-ink-700">Así se vería con datos de ejemplo:</p>
          <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-sm text-ink-900" data-testid="plantilla-vista">{preview}</pre>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary btn-sm tap" disabled={saving} data-testid="guardar-plantilla">{saving ? "Guardando…" : "Guardar"}</button>
          <button type="submit" formAction={reset} className="btn-secondary btn-sm tap" disabled={resetting || !custom && !resetState.ok} data-testid="restaurar-plantilla">Volver al original</button>
          {msg && "o" in msg && <span className="text-sm text-green-800" role="status">{msg.o}</span>}
          {msg && "e" in msg && <span className="text-sm text-red-700" role="alert">{msg.e}</span>}
        </div>
      </form>
    </section>
  );
}

export const ALL_TEMPLATES = TEMPLATES;
