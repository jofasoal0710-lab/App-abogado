"use client";

import { useState, useTransition } from "react";
import { createFollowupTasksAction, scheduleNextCallAction, type EndSummary, type VideoLinkState } from "@/app/(app)/expedientes/[id]/video/actions";
import { Icon } from "@/components/icons";
import { copyText } from "@/lib/clipboard";

/** Tareas de seguimiento: las líneas de las notas de la cita, para marcar cuáles se vuelven tareas del expediente. */
export function FollowupTasks({ roomId, data }: { roomId: number; data: EndSummary }) {
  const [picked, setPicked] = useState<boolean[]>(() => data.taskLines.map(() => true));
  const [due, setDue] = useState(data.taskDue);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!data.taskLines.length) return null;
  const chosen = data.taskLines.filter((_, i) => picked[i]);
  return (
    <section className="card card-pad" aria-labelledby="h-tareas" data-testid="tareas-seguimiento">
      <h3 id="h-tareas" className="font-serif text-lg font-semibold">
        ¿Crear tareas de seguimiento?
      </h3>
      <p className="mt-1 text-sm text-ink-600">Cada línea de sus notas puede volverse una tarea del expediente, a su nombre.{data.tasksCreated > 0 && ` Ya se crearon ${data.tasksCreated} desde esta cita.`}</p>
      <form
        className="mt-2 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setMsg(await createFollowupTasksAction(roomId, chosen, due)));
        }}
      >
        <ul className="space-y-1">
          {data.taskLines.map((line, i) => (
            <li key={line}>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={picked[i]} onChange={(e) => setPicked(picked.map((p, j) => (j === i ? e.target.checked : p)))} data-testid={`tarea-linea-${i}`} />
                <span>{line}</span>
              </label>
            </li>
          ))}
        </ul>
        <label className="block text-sm sm:max-w-[12rem]">
          <span className="label">Vence el</span>
          <input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} data-testid="tareas-fecha" />
        </label>
        <button className="btn-primary btn-sm" disabled={pending || !chosen.length} data-testid="crear-tareas">
          {pending ? "Creando…" : chosen.length === 1 ? "Crear 1 tarea" : `Crear ${chosen.length} tareas`}
        </button>
        {msg?.ok && (
          <p className="text-sm text-emerald-800" role="status" data-testid="tareas-creadas">
            ✓ {msg.ok}
          </p>
        )}
        {msg?.error && (
          <p className="text-sm text-red-700" role="alert">
            {msg.error}
          </p>
        )}
      </form>
    </section>
  );
}

/** Agendar la próxima cita del mismo expediente, con la invitación lista para el cliente. */
export function NextCall({ roomId, data }: { roomId: number; data: EndSummary }) {
  const [when, setWhen] = useState(data.nextWhen);
  const [minutes, setMinutes] = useState(String(data.nextMinutes));
  const [res, setRes] = useState<VideoLinkState>(undefined);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  return (
    <section className="card card-pad" aria-labelledby="h-proxima" data-testid="proxima-cita">
      <h3 id="h-proxima" className="font-serif text-lg font-semibold">
        ¿Agendar la próxima cita?
      </h3>
      {res?.message ? (
        <div className="mt-2 space-y-2" data-testid="proxima-lista">
          <p className="text-sm text-emerald-800" role="status">
            ✓ Cita agendada para {res.when}. Ya está en la agenda del expediente.
          </p>
          <textarea className="input text-sm" rows={6} readOnly value={res.message} aria-label="Invitación para el cliente" data-testid="proxima-mensaje" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={async () => setCopied(await copyText(res.message ?? ""))} data-testid="proxima-copiar">
              <Icon name="copiar" className="h-4 w-4" /> {copied ? "✓ Copiado" : "Copiar invitación"}
            </button>
            {res.waHref && (
              <a className="btn-secondary btn-sm inline-flex items-center gap-1.5" href={res.waHref} target="_blank" rel="noopener noreferrer" data-testid="proxima-whatsapp">
                <Icon name="enviar" className="h-4 w-4" /> {res.hasPhone ? "Enviar por WhatsApp al cliente" : "Enviar por WhatsApp"}
              </a>
            )}
          </div>
        </div>
      ) : (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setRes(await scheduleNextCallAction(roomId, when, Number(minutes))));
          }}
        >
          <p className="text-sm text-ink-600">Mismo expediente y mismo asunto («{data.nextTitle}»). Se crea el enlace del cliente y el evento en la agenda.</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
            <label className="text-sm">
              <span className="label">Fecha y hora</span>
              <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} data-testid="proxima-fecha" />
            </label>
            <label className="text-sm">
              <span className="label">Minutos</span>
              <input className="input" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} data-testid="proxima-minutos" />
            </label>
          </div>
          <button className="btn-primary btn-sm" disabled={pending} data-testid="agendar-proxima">
            {pending ? "Agendando…" : "Agendar la próxima cita"}
          </button>
          {res?.error && (
            <p className="text-sm text-red-700" role="alert">
              {res.error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
