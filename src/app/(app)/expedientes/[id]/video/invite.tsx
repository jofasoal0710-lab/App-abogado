"use client";

import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { Field } from "@/components/ui";
import { copyText } from "@/lib/clipboard";
import { createRoomAction, renewLinkAction, rescheduleRoomAction, reminderMessageAction, type VideoLinkState } from "./actions";

/** La invitación lista: el mensaje (con el día, la hora y el enlace), copiarlo, abrirlo en WhatsApp y entrar a la sala. */
function InviteBox({ state, heading }: { state: NonNullable<VideoLinkState>; heading?: string }) {
  const [copied, setCopied] = useState<"msg" | "link" | "no" | null>(null);
  if (!state.link && !state.message) return null;
  return (
    <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status" data-testid="enlace-cita">
      <p className="font-medium">
        {heading ?? (state.when ? `Cita programada: ${state.when}` : `Enlace listo (válido ${state.hours} ${state.hours === 1 ? "hora" : "horas"}).`)}
        {state.link && !state.when && " Copie ahora el enlace o el mensaje."}
      </p>
      {state.message && (
        <>
          <label className="mt-3 block text-xs font-medium" htmlFor="msg-invitacion">
            Mensaje para el cliente
          </label>
          <textarea id="msg-invitacion" readOnly rows={6} value={state.message} className="input mt-1 text-xs" onFocus={(e) => e.currentTarget.select()} data-testid="mensaje-invitacion" />
        </>
      )}
      {state.link && <input readOnly value={state.link} className="input mt-2 font-mono text-xs" aria-label="Enlace para el cliente" onFocus={(e) => e.currentTarget.select()} data-testid="enlace-cita-url" />}
      <div className="mt-3 flex flex-wrap gap-2">
        {state.message && (
          <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={async () => setCopied((await copyText(state.message!)) ? "msg" : "no")} data-testid="copiar-mensaje">
            <Icon name="copiar" className="h-4 w-4" /> {copied === "msg" ? "✓ Copiado" : copied === "no" ? "No se pudo copiar" : "Copiar mensaje"}
          </button>
        )}
        {state.link && (
          <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={async () => setCopied((await copyText(state.link!)) ? "link" : "no")}>
            <Icon name="enlace" className="h-4 w-4" /> {copied === "link" ? "✓ Copiado" : "Copiar solo el enlace"}
          </button>
        )}
        {state.waHref && (
          <a className="btn-secondary btn-sm inline-flex items-center gap-1.5" href={state.waHref} target="_blank" rel="noopener noreferrer" data-testid="enviar-whatsapp">
            <Icon name="enviar" className="h-4 w-4" /> {state.hasPhone ? "Enviar por WhatsApp al cliente" : "Enviar por WhatsApp"}
          </a>
        )}
        {/* Carga completa (no <Link>): la política de permisos de cámara es del documento. */}
        {state.roomId && (
          <a className="btn-primary btn-sm" href={`/video/${state.roomId}`} data-testid="entrar-sala-ahora">
            {state.when ? "Iniciar la cita ahora" : "Entrar a la sala"}
          </a>
        )}
      </div>
      <p className="mt-3 text-xs text-emerald-800">
        {state.when ? "El enlace del cliente se abre 15 minutos antes de la hora. Su evento ya está en la agenda, con el enlace de la sala para usted." : "El cliente solo necesita un navegador con cámara y micrófono. La grabación solo ocurre si él la acepta durante la cita."}
      </p>
    </div>
  );
}

export function NewRoomForm({ matterId }: { matterId: number }) {
  const [state, action, pending] = useActionState(createRoomAction.bind(null, matterId), undefined);
  const [when, setWhen] = useState("");
  // Controlados: al terminar una acción React vacía los campos sin estado, y un error de validación haría perder lo escrito.
  const [title, setTitle] = useState("Cita en video");
  const [minutes, setMinutes] = useState("30");
  const [hours, setHours] = useState("24");
  return (
    <form action={action} className="card card-pad" data-testid="nueva-cita">
      <h2 className="mb-1 font-serif text-lg font-semibold">Agendar una cita en video</h2>
      <p className="mb-4 text-sm text-ink-600">
        Con fecha y hora, queda en la agenda y el cliente recibe un mensaje con el enlace. Sin fecha, se crea una sala inmediata. La cita es de navegador a navegador y solo pueden entrar usted y quien tenga el enlace.
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem_7rem]">
        <Field label="Asunto">
          <input className="input" name="title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Fecha y hora (opcional)" hint="Si la indica, queda en la agenda.">
          <input className="input" type="datetime-local" name="scheduledAt" value={when} onChange={(e) => setWhen(e.target.value)} min="2000-01-01T00:00" max="2100-12-31T23:59" data-testid="cita-fecha" />
        </Field>
        <Field label="Duración (min)">
          <input className="input" name="minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
      </div>
      {!when && (
        <div className="mt-3 max-w-[12rem]">
          <Field label="Enlace válido (horas)" hint="Solo para citas sin fecha.">
            <input className="input" name="hours" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        </div>
      )}
      <div className="mt-4">
        <button className="btn-primary" disabled={pending} data-testid="crear-cita">
          {pending ? "Creando…" : when ? "Agendar y crear el enlace" : "Crear sala y enlace"}
        </button>
      </div>
      {state?.error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state && !state.error && <InviteBox state={state} />}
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
      {state && !state.error && (
        <div className="mt-2 w-full max-w-xl text-left">
          <InviteBox state={state} heading="Enlace nuevo: el anterior ya no funciona." />
        </div>
      )}
    </form>
  );
}

/** Mover una cita programada a otra hora (el enlace del cliente no cambia). */
export function RescheduleForm({ roomId, minutes }: { roomId: number; minutes: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(rescheduleRoomAction.bind(null, roomId), undefined);
  return (
    <div className="inline-block text-left">
      <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid={`reprogramar-${roomId}`}>
        Reprogramar
      </button>
      {open && (
        <form action={action} className="mt-2 flex flex-wrap items-end gap-2 rounded-md border border-ink-200 bg-surface p-3">
          <label className="text-xs">
            <span className="label">Nueva fecha y hora</span>
            <input className="input" type="datetime-local" name="scheduledAt" required min="2000-01-01T00:00" max="2100-12-31T23:59" data-testid={`nueva-hora-${roomId}`} />
          </label>
          <label className="text-xs">
            <span className="label">Min</span>
            <input className="input w-20" name="minutes" inputMode="numeric" defaultValue={String(minutes)} />
          </label>
          <button className="btn-primary btn-sm" disabled={pending} data-testid={`guardar-hora-${roomId}`}>
            {pending ? "…" : "Guardar"}
          </button>
        </form>
      )}
      {state?.error && <p className="mt-1 text-xs text-red-700">{state.error}</p>}
      {state && !state.error && open && <InviteBox state={state} heading={`Nueva hora: ${state.when} Avise al cliente:`} />}
    </div>
  );
}

/** Recordatorios para el cliente, listos para WhatsApp: el día antes y una hora antes. */
export function ReminderButtons({ roomId, dayDone, hourDone }: { roomId: number; dayDone: boolean; hourDone: boolean }) {
  const [out, setOut] = useState<{ kind: "dia" | "hora"; message?: string; waHref?: string; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const make = (kind: "dia" | "hora") =>
    start(async () => {
      setCopied(false);
      setOut({ kind, ...(await reminderMessageAction(roomId, kind)) });
    });
  return (
    <div className="inline-block text-left">
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn-ghost btn-sm" onClick={() => make("dia")} disabled={pending} data-testid={`recordar-dia-${roomId}`}>
          {dayDone ? "✓ " : ""}Recordar (día antes)
        </button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => make("hora")} disabled={pending} data-testid={`recordar-hora-${roomId}`}>
          {hourDone ? "✓ " : ""}Recordar (1 h antes)
        </button>
      </div>
      {out?.error && <p className="mt-1 text-xs text-red-700">{out.error}</p>}
      {out?.message && (
        <div className="mt-2 w-full max-w-md rounded-md border border-ink-200 bg-surface p-3" data-testid="recordatorio">
          <p className="whitespace-pre-line text-xs text-ink-700">{out.message}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={async () => setCopied(await copyText(out.message!))}>
              {copied ? "✓ Copiado" : "Copiar"}
            </button>
            {out.waHref && (
              <a className="btn-secondary btn-sm" href={out.waHref} target="_blank" rel="noopener noreferrer">
                Abrir WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
