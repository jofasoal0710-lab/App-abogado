"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { copyText } from "@/lib/clipboard";
import { whatsappLink, type ClientMessage } from "@/lib/demand-client-messages";
import { STANCE_LABELS, type ClientAnswers } from "@/lib/demand-client-answers";

export type FactRow = { n: number; text: string };

/** «Para el cliente»: machotes de mensaje editables y las respuestas que el cliente dio en su portal. */
export function ClientCorner(props: {
  id: number;
  messages: ClientMessage[];
  phone: string | null;
  portalShared: boolean;
  shared: boolean;
  facts: FactRow[];
  answers: ClientAnswers;
  setShare: (id: number, on: boolean) => Promise<{ ok: boolean; error?: string }>;
  apply: (id: number, n: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(props.messages.map((m) => [m.key, m.text])));
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const answered = props.facts.filter((f) => props.answers[String(f.n)]);

  function toggle(on: boolean) {
    setError(null);
    start(async () => {
      const r = await props.setShare(props.id, on);
      if (!r.ok) setError(r.error ?? "No se pudo cambiar.");
      else router.refresh();
    });
  }
  function use(n: number) {
    setError(null);
    start(async () => {
      const r = await props.apply(props.id, n);
      if (!r.ok) setError(r.error ?? "No se pudo usar la respuesta.");
      else router.refresh();
    });
  }

  return (
    <section className="card card-pad mt-6" aria-labelledby="para-cliente" data-testid="para-cliente">
      <h2 id="para-cliente" className="font-semibold">Para el cliente</h2>
      <p className="mt-1 text-sm text-ink-600">Mensajes listos para pedirle lo que falta y un cuestionario por hecho en su portal. Edita el texto antes de enviarlo.</p>

      <div className="mt-4 space-y-3">
        {props.messages.map((m) => {
          const wa = whatsappLink(props.phone, texts[m.key] ?? m.text);
          return (
            <details key={m.key} className="rounded-lg border border-ink-200" data-testid={`machote-${m.key}`}>
              <summary className="cursor-pointer px-4 py-2 font-medium">{m.title}</summary>
              <div className="space-y-2 px-4 pb-4">
                <textarea className="input min-h-44 text-sm" value={texts[m.key] ?? m.text} onChange={(e) => setTexts((p) => ({ ...p, [m.key]: e.target.value }))} aria-label={m.title} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary btn-sm" onClick={async () => { if (await copyText(texts[m.key] ?? m.text)) { setCopied(m.key); setTimeout(() => setCopied(null), 2000); } }}>
                    {copied === m.key ? "Copiado ✓" : "Copiar"}
                  </button>
                  {wa && <a className="btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer">Abrir en WhatsApp</a>}
                </div>
              </div>
            </details>
          );
        })}
      </div>

      <div className="mt-5 rounded-lg border border-ink-200 p-4" data-testid="cuestionario">
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={props.shared} disabled={pending} onChange={(e) => toggle(e.target.checked)} className="mt-1" data-testid="cuestionario-activar" />
          <span>
            <b>Publicar las preguntas por hecho en el portal del cliente.</b>{" "}
            <span className="text-ink-600">Para cada hecho de la demanda, el cliente marca si es cierto, falso o parcial y explica. Sus respuestas aparecen aquí.</span>
            {!props.portalShared && <span className="mt-1 block text-sm text-amber-900">El expediente todavía no está compartido con el cliente en su portal.</span>}
          </span>
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        {props.shared && (
          <div className="mt-4" data-testid="respuestas-cliente">
            <p className="text-sm font-medium">El cliente respondió {answered.length} de {props.facts.length} hechos.</p>
            {answered.length > 0 && (
              <ul className="mt-2 divide-y divide-ink-100 text-sm">
                {answered.map((f) => {
                  const a = props.answers[String(f.n)];
                  return (
                    <li key={f.n} className="flex flex-wrap items-start justify-between gap-3 py-2" data-testid={`respuesta-hecho-${f.n}`}>
                      <span className="min-w-0 max-w-2xl">
                        <b>Hecho {f.n}:</b> <span className="text-ink-600">{f.text.length > 140 ? `${f.text.slice(0, 140)}…` : f.text}</span>
                        <br /><span className="font-medium">{STANCE_LABELS[a.stance]}</span>{a.note ? <span className="text-ink-700"> — {a.note}</span> : null}
                      </span>
                      <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => use(f.n)}>Usar en mi respuesta</button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
