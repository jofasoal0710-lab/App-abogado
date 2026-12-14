"use client";

import { copyText } from "@/lib/clipboard";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { saveToolResultAction, type SaveResultState } from "./actions";

export type MatterOption = { id: number; label: string };

export type ResultContext = {
  toolId: string;
  /** Expediente desde el que se abrió la calculadora (ya elegido). */
  matter: MatterOption | null;
  /** Expedientes abiertos a los que se tiene acceso, para elegir uno si no vino ninguno. */
  matters: MatterOption[];
};

/**
 * Envuelve el resultado de una calculadora y añade: guardar en el expediente como nota, agregar el
 * vencimiento a Control de plazos y copiar. El texto guardado es el que se ve en pantalla.
 */
export function ResultBox({ ctx, due, title, children }: { ctx: ResultContext; due?: string; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [matterId, setMatterId] = useState<string>(ctx.matter ? String(ctx.matter.id) : "");
  const [plazoTitle, setPlazoTitle] = useState(title);
  const [state, setState] = useState<SaveResultState>();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [pending, start] = useTransition();
  const ids = { matter: useId(), title: useId() };
  const text = () => ref.current?.innerText ?? "";

  const run = (mode: "nota" | "plazo") =>
    start(async () => {
      setState(undefined);
      setState(await saveToolResultAction({ toolId: ctx.toolId, matterId: Number(matterId), mode, text: text(), title: plazoTitle, due }));
    });

  return (
    <div data-testid="resultado">
      <div ref={ref}>{children}</div>
      <div className="mt-4 rounded-lg border border-ink-200 bg-ink-50 p-3 text-sm" data-testid="acciones-resultado">
        <div className="flex flex-wrap items-end gap-3">
          {ctx.matter ? (
            <p className="min-w-0 basis-full">
              Expediente: <strong>{ctx.matter.label}</strong>
            </p>
          ) : (
            <label className="min-w-0 basis-full sm:basis-auto sm:flex-1" htmlFor={ids.matter}>
              <span className="mb-1 block font-medium text-ink-700">Expediente</span>
              <select id={ids.matter} className="input" value={matterId} onChange={(e) => setMatterId(e.target.value)}>
                <option value="">Elige un expediente…</option>
                {ctx.matters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {due && (
            <label className="min-w-0 basis-full sm:basis-auto sm:flex-1" htmlFor={ids.title}>
              <span className="mb-1 block font-medium text-ink-700">Título del plazo</span>
              <input id={ids.title} className="input" value={plazoTitle} maxLength={250} onChange={(e) => setPlazoTitle(e.target.value)} />
            </label>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {due && (
            <button type="button" className="btn-primary btn-sm" disabled={pending || !matterId} onClick={() => run("plazo")}>
              Agregar a Control de plazos
            </button>
          )}
          <button type="button" className={due ? "btn-secondary btn-sm" : "btn-primary btn-sm"} disabled={pending || !matterId} onClick={() => run("nota")}>
            Guardar como nota en el expediente
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={async () => {
              const ok = await copyText(text().trim());
              setCopied(ok);
              setCopyFailed(!ok);
              setTimeout(() => { setCopied(false); setCopyFailed(false); }, 2500);
            }}
          >
            {copied ? "✓ Copiado" : copyFailed ? "No se pudo copiar" : "Copiar resultado"}
          </button>
        </div>
        {!matterId && !ctx.matter && <p className="mt-2 text-xs text-ink-600">Elige el expediente para guardar el resultado o crear el plazo.</p>}
        <div aria-live="polite">
          {state?.ok && (
            <p className="mt-2 font-medium text-green-800" data-testid="resultado-guardado">
              {state.ok}{" "}
              {state.href && (
                <Link href={state.href} className="underline">
                  Ver en el expediente
                </Link>
              )}
            </p>
          )}
          {state?.error && (
            <p role="alert" className="mt-2 font-medium text-red-700">
              {state.error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
