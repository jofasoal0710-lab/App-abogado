"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { logEventTimeAction, postponeEventAction, toggleEventAction } from "./actions";

/*
 * La pregunta «¿Cuánto tiempo te llevó?» vive en un aviso fijo de la pantalla (TimePromptHost, en el
 * diseño de la app) y no en la fila: al completar algo, la fila suele desaparecer de la lista («Mis
 * tareas» solo muestra lo pendiente) y la pregunta se perdería con ella.
 */
type Prompt = { id: number; title: string };
let current: Prompt | null = null;
const listeners = new Set<() => void>();
function setPrompt(p: Prompt | null) {
  current = p;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Casilla para completar un plazo, tarea o evento; si es de un expediente, luego pregunta el tiempo. */
export function CompleteControl({ id, completed, matterId, title }: { id: number; completed: boolean; matterId: number | null; title: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      onClick={() =>
        start(async () => {
          await toggleEventAction(id);
          if (!completed && matterId) setPrompt({ id, title });
        })
      }
      disabled={pending}
      aria-label={completed ? "Marcar como pendiente" : "Marcar como completado"}
      title={`${completed ? "Marcar como pendiente" : "Marcar como completado"}: ${title}`}
      data-testid="completar"
      className={`relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs before:absolute before:-inset-3 before:content-[''] ${
        completed ? "border-emerald-600 bg-emerald-600 text-white" : "border-ink-300 bg-surface text-transparent hover:border-brand-500"
      }`}
    >
      ✓
    </button>
  );
}

/** Botón grande «Hecho» (pantalla «Hoy»): lo mismo que la casilla, pero fácil de tocar con el pulgar. */
export function CompleteButton({ id, matterId, title }: { id: number; matterId: number | null; title: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn-primary min-h-12 flex-1 px-4"
      disabled={pending}
      data-testid="hoy-hecho"
      aria-label={`Marcar como hecho: ${title}`}
      onClick={() =>
        start(async () => {
          await toggleEventAction(id);
          if (matterId) setPrompt({ id, title });
        })
      }
    >
      {pending ? "Guardando…" : "✓ Hecho"}
    </button>
  );
}

const QUICK: [string, string][] = [["15m", "15 min"], ["30m", "30 min"], ["1h", "1 h"], ["2h", "2 h"]];

/** El aviso «¿Cuánto tiempo te llevó?» (uno a la vez), abajo a la izquierda; se puede omitir. */
export function TimePromptHost() {
  const prompt = useSyncExternalStore(subscribe, () => current, () => null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  useEffect(() => {
    if (!msg?.ok) return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);
  const log = (d: string) =>
    start(async () => {
      if (!prompt) return;
      const r = await logEventTimeAction(prompt.id, d);
      setMsg(r);
      if (r.ok) setPrompt(null);
    });
  if (!prompt && !msg) return null;
  return (
    <div
      className="no-print pop-enter fixed bottom-4 left-4 right-4 z-40 max-w-md rounded-xl border border-ink-200 bg-surface p-4 text-sm shadow-lg sm:right-auto lg:left-72"
      role="dialog"
      aria-label="Registrar el tiempo"
      data-testid="preguntar-tiempo"
    >
      {prompt && (
        <>
          <p className="font-medium text-ink-900">Hecho: {prompt.title}</p>
          <p className="mb-2 text-ink-600">¿Cuánto tiempo te llevó? Se registra en las horas del expediente.</p>
          <div className="flex flex-wrap items-center gap-2">
            {QUICK.map(([v, l]) => (
              <button key={v} type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => log(v)}>
                {l}
              </button>
            ))}
            <CustomDuration key={prompt.id} disabled={pending} onLog={log} />
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setPrompt(null); setMsg(null); }}>
              No registrar
            </button>
          </div>
        </>
      )}
      {msg?.ok && <p role="status" className="font-medium text-emerald-700">{msg.ok}</p>}
      {msg?.error && <p role="alert" className="mt-2 text-red-700">{msg.error}</p>}
    </div>
  );
}

function CustomDuration({ disabled, onLog }: { disabled: boolean; onLog: (d: string) => void }) {
  const [custom, setCustom] = useState("");
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (custom.trim()) onLog(custom.trim());
      }}
    >
      <input className="input h-9 w-20 py-1" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="1:15" aria-label="Otra duración" />
      <button className="btn-secondary btn-sm" disabled={disabled}>Registrar</button>
    </form>
  );
}

/** «Mañana»: pospone una tarea o reunión un día (los plazos y audiencias no se posponen). */
export function PostponeButton({ id, title }: { id: number; title: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  return (
    <>
      <button
        type="button"
        className="btn-ghost btn-sm"
        disabled={pending}
        aria-label={`Posponer a mañana: ${title}`}
        title="Posponer a mañana"
        data-testid="posponer"
        onClick={() => start(async () => setError((await postponeEventAction(id)).error))}
      >
        {pending ? "…" : "Mañana"}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </>
  );
}
