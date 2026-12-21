"use client";

import { useActionState, useState } from "react";
import { Field } from "@/components/ui";
import { copyText } from "@/lib/clipboard";
import { createRoomAction, renewLinkAction, type VideoLinkState } from "./actions";

/** El enlace del cliente: se muestra una sola vez, con copiar y WhatsApp. */
function LinkBox({ state }: { state: NonNullable<VideoLinkState> }) {
  const [copied, setCopied] = useState<"si" | "no" | null>(null);
  if (!state.link) return null;
  const wa = `https://wa.me/?text=${encodeURIComponent(`Hola, le comparto el enlace para nuestra cita en video: ${state.link}\nSolo necesita su teléfono o computadora con cámara y micrófono. No necesita cuenta ni instalar nada.`)}`;
  return (
    <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status" data-testid="enlace-cita">
      <p className="font-medium">Enlace listo (válido {state.hours} {state.hours === 1 ? "hora" : "horas"}). Cópialo ahora: no se volverá a mostrar.</p>
      <input readOnly value={state.link} className="input mt-2 font-mono text-xs" aria-label="Enlace para el cliente" onFocus={(e) => e.currentTarget.select()} data-testid="enlace-cita-url" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={async () => {
            setCopied((await copyText(state.link!)) ? "si" : "no");
          }}
        >
          {copied === "si" ? "✓ Copiado" : copied === "no" ? "No se pudo copiar" : "Copiar enlace"}
        </button>
        <a className="btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer">
          Enviar por WhatsApp
        </a>
        {/* Carga completa (no <Link>): la política de permisos de cámara es del documento. */}
        <a className="btn-primary btn-sm" href={`/video/${state.roomId}`}>
          Entrar a la sala
        </a>
      </div>
      <p className="mt-3 text-xs text-emerald-800">El cliente solo necesita un navegador con cámara y micrófono. No necesita cuenta ni instalar nada. La grabación solo ocurre si él la acepta durante la cita.</p>
    </div>
  );
}

export function NewRoomForm({ matterId }: { matterId: number }) {
  const [state, action, pending] = useActionState(createRoomAction.bind(null, matterId), undefined);
  return (
    <form action={action} className="card card-pad" data-testid="nueva-cita">
      <h2 className="mb-1 font-serif text-lg font-semibold">Nueva cita en video</h2>
      <p className="mb-4 text-sm text-ink-600">Se crea una sala privada y un enlace para el cliente. La cita es de navegador a navegador y solo pueden entrar usted y quien tenga el enlace.</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem_9rem]">
        <Field label="Asunto">
          <input className="input" name="title" maxLength={120} defaultValue="Cita en video" />
        </Field>
        <Field label="Fecha y hora (opcional)" hint="Si la indica, queda en la agenda.">
          <input className="input" type="datetime-local" name="scheduledAt" min="2000-01-01T00:00" max="2100-12-31T23:59" />
        </Field>
        <Field label="Enlace válido (horas)">
          <input className="input" name="hours" inputMode="numeric" defaultValue="24" />
        </Field>
      </div>
      <div className="mt-4">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Creando…" : "Crear sala y enlace"}
        </button>
      </div>
      {state?.error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state?.link && <LinkBox state={state} />}
    </form>
  );
}

export function RenewLink({ roomId }: { roomId: number }) {
  const [state, action, pending] = useActionState(renewLinkAction.bind(null, roomId), undefined);
  return (
    <form action={action} className="inline-block">
      <input type="hidden" name="hours" value="24" />
      <button className="btn-ghost btn-sm" disabled={pending} title="El enlace anterior deja de funcionar">
        {pending ? "…" : "Nuevo enlace"}
      </button>
      {state?.error && <span className="ml-2 text-xs text-red-700">{state.error}</span>}
      {state?.link && (
        <div className="mt-2 w-full max-w-xl text-left">
          <LinkBox state={state} />
        </div>
      )}
    </form>
  );
}
