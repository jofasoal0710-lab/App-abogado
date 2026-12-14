"use client";

import { copyText } from "@/lib/clipboard";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/actions";

export function ClosingForm({
  action,
  letter: initialLetter,
  warnings,
  openRequests,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  letter: string;
  warnings: number;
  openRequests: number;
}) {
  const [letter, setLetter] = useState(initialLetter);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  function printLetter() {
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) return;
    const doc = w.document;
    doc.title = "Carta de cierre";
    const pre = doc.createElement("pre");
    pre.textContent = letter;
    pre.style.cssText = "font: 12pt/1.6 Georgia, serif; white-space: pre-wrap; margin: 2.5cm;";
    doc.body.appendChild(pre);
    w.print();
  }

  return (
    <ActionForm action={action} className="space-y-6">
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold text-ink-900">Cómo cerrarlo</h2>
        <fieldset className="flex flex-wrap gap-4 text-sm">
          <legend className="sr-only">Estado final</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="status" value="cerrado" defaultChecked /> Cerrado
            <span className="text-ink-500">(terminado, sigue a mano)</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="status" value="archivado" /> Archivado
            <span className="text-ink-500">(sale de las listas de trabajo)</span>
          </label>
        </fieldset>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink-800">Resultado del caso (opcional)</span>
          <textarea name="outcome" rows={2} className="input" placeholder="Ej.: Sentencia favorable; acuerdo conciliatorio homologado…" maxLength={2000} />
        </label>
        {openRequests > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="closeRequests" defaultChecked /> Cerrar también los pedidos de documentos abiertos en el portal
          </label>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink-900">Carta de cierre para el cliente</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={async () => {
                const ok = await copyText(letter);
                setCopied(ok);
                setCopyFailed(!ok);
                setTimeout(() => { setCopied(false); setCopyFailed(false); }, 2500);
              }}
            >
              {copied ? "✓ Copiada" : copyFailed ? "No se pudo copiar" : "Copiar"}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={printLetter}>
              Imprimir
            </button>
          </div>
        </div>
        <p className="text-sm text-ink-500">Puedes corregirla aquí antes de copiarla o imprimirla.</p>
        <textarea
          name="letter"
          aria-label="Carta de cierre"
          rows={16}
          className="input font-serif leading-relaxed"
          value={letter}
          onChange={(e) => setLetter(e.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="saveLetter" defaultChecked /> Guardar la carta como nota del expediente
        </label>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        {warnings > 0 && (
          <label className="flex items-center gap-2 text-sm font-medium text-amber-800">
            <input type="checkbox" name="force" /> Cerrar de todos modos ({warnings} {warnings === 1 ? "pendiente" : "pendientes"})
          </label>
        )}
        <SubmitButton pendingText="Cerrando…">Cerrar expediente</SubmitButton>
      </div>
    </ActionForm>
  );
}
