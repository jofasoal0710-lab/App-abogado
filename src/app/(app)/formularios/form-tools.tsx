"use client";

import { useEffect, useRef, useState } from "react";
import { LegalDocument } from "@/components/legal-document";
import type { Block } from "@/lib/forms/engine";
import type { FieldIssues } from "@/lib/spellcheck";
import { ISSUE_LABELS } from "@/lib/text-rules";

/** Vista previa del documento con lo escrito hasta ahora (sin guardar nada). */
export function PreviewDialog({ blocks, onClose }: { blocks: Block[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Vista previa" className="m-auto max-h-[92vh] w-[min(56rem,96vw)] rounded-xl p-0 backdrop:bg-ink-900/50">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-ink-100 bg-surface px-5 py-3">
        <p className="font-serif text-lg font-semibold">Vista previa</p>
        <button type="button" className="btn-secondary btn-sm" onClick={() => ref.current?.close()}>
          Cerrar
        </button>
      </div>
      <div className="bg-ink-100 p-3 sm:p-6">
        <div className="mx-auto shadow-sm">
          <LegalDocument blocks={blocks} />
        </div>
      </div>
    </dialog>
  );
}

/** Resultado de la revisión de ortografía y estilo, con «Corregir» para las sugerencias. */
export function SpellingPanel({ results, onFix, onClose }: { results: FieldIssues[]; onFix: (field: string, word: string, replacement: string) => void; onClose: () => void }) {
  const [fixed, setFixed] = useState<Set<string>>(new Set());
  const total = results.reduce((s, r) => s + r.issues.length, 0);
  return (
    <section aria-live="polite" className={`rounded-lg border p-4 ${total ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-medium text-ink-900">{total ? `Revisión: ${total} ${total === 1 ? "observación" : "observaciones"}` : "Revisión: no encontré errores de ortografía ni de puntuación."}</h2>
        <button type="button" className="btn-ghost btn-sm" onClick={onClose}>
          Cerrar
        </button>
      </div>
      {results.map((r) => (
        <div key={r.field} className="mt-3">
          <p className="text-sm font-semibold text-ink-800">{r.label}</p>
          <ul className="mt-1 space-y-1.5">
            {r.issues.map((i, n) => {
              const id = `${r.field}-${i.index}-${n}`;
              return (
                <li key={id} className="rounded-md bg-surface px-3 py-2 text-sm">
                  <span className="mr-2 rounded bg-ink-100 px-1.5 py-0.5 text-xs text-ink-600">{ISSUE_LABELS[i.kind]}</span>
                  {i.message}
                  <span className="mt-0.5 block text-xs text-ink-500">{i.excerpt}</span>
                  {i.word && i.suggestions && i.suggestions.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {fixed.has(id) ? (
                        <span className="text-xs text-emerald-700">Corregido</span>
                      ) : (
                        i.suggestions.slice(0, 3).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => {
                              onFix(r.field, i.word!, s);
                              setFixed(new Set(fixed).add(id));
                            }}
                          >
                            {i.kind === "ortografia" ? `Cambiar por «${s}»` : "Corregir"}
                          </button>
                        ))
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {total > 0 && <p className="mt-3 text-xs text-ink-500">Revisión automática de ortografía y puntuación (diccionario de español en el servidor; el texto no sale de la app). No sustituye una lectura atenta.</p>}
    </section>
  );
}
