"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { emailSummaryAction, endSummaryAction, logRoomHoursAction, saveRoomNotesAction, type EndSummary } from "@/app/(app)/expedientes/[id]/video/actions";
import { copyText } from "@/lib/clipboard";
import { FollowupTasks, NextCall } from "./room-followup";

/** Barra que se mueve con la voz: sirve para comprobar que el micrófono capta sonido antes de entrar. No usa estado de React (se anima sola). */
export function MicMeter({ stream, active }: { stream: MediaStream | null; active: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const [heard, setHeard] = useState(false);
  useEffect(() => {
    const track = stream?.getAudioTracks()[0];
    if (!stream || !track || !active || typeof AudioContext === "undefined") return;
    let raf = 0;
    let stop = false;
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let loud = 0;
    const tick = () => {
      if (stop) return;
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const level = Math.min(1, peak / 64);
      if (bar.current) bar.current.style.width = `${Math.round(level * 100)}%`;
      if (level > 0.12 && ++loud === 6) setHeard(true);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      src.disconnect();
      void ctx.close().catch(() => {});
    };
  }, [stream, active]);
  return (
    <div className="mt-3" data-testid="medidor-microfono">
      <div className="flex items-center justify-between text-sm">
        <span className="label mb-0">Su micrófono</span>
        <span className={`text-xs ${!active ? "text-red-700" : heard ? "text-emerald-700" : "text-ink-500"}`} data-testid="medidor-estado">
          {!active ? "Apagado" : heard ? "✓ Le escuchamos bien" : "Diga algo para probarlo"}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100" role="presentation">
        <div ref={bar} className="h-full w-0 rounded-full bg-emerald-500 transition-[width] duration-75" />
      </div>
    </div>
  );
}

/** Notas de la abogada durante la cita: se guardan solas mientras escribe y, al terminar, pasan a una nota del expediente. */
export function NotesPanel({ roomId, initial }: { roomId: number; initial: string }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<"guardado" | "guardando" | "error">("guardado");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState("guardando");
    const t = setTimeout(async () => {
      try {
        const r = await saveRoomNotesAction(roomId, text);
        setState(r.ok ? "guardado" : "error");
      } catch {
        setState("error");
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [text, roomId]);
  return (
    <section className="mt-3 rounded-xl border border-ink-200 bg-surface p-3" aria-label="Notas de la cita" data-testid="panel-notas">
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor="notas-cita" className="text-sm font-medium text-ink-900">
          Notas de la cita
        </label>
        <span className="text-xs text-ink-500" role="status" data-testid="notas-estado">
          {state === "guardando" ? "Guardando…" : state === "error" ? "No se pudo guardar" : "✓ Guardado"}
        </span>
      </div>
      <textarea id="notas-cita" className="input min-h-28" rows={5} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Una idea por línea. Al terminar quedan en el expediente y se pueden convertir en un resumen para el cliente." data-testid="notas-texto" />
    </section>
  );
}

/** Aviso fijo cuando la conexión viene débil: lo más útil es apagar la cámara y dejar solo el audio. */
export function WeakBanner({ camOn, onCamOff, who }: { camOn: boolean; onCamOff: () => void; who: "host" | "guest" }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="conexion-debil">
      <span>{who === "guest" ? "Su conexión es débil. Apague su cámara para que el audio se escuche mejor." : "La conexión viene débil. Si el audio se corta, apague su cámara o pídale al cliente que apague la suya."}</span>
      {camOn && (
        <button type="button" className="btn-secondary btn-sm" onClick={onCamOff} data-testid="apagar-por-conexion">
          Apagar mi cámara
        </button>
      )}
    </div>
  );
}

/** Pitido corto para avisar que el cliente entró (la abogada puede no estar mirando la pantalla). */
export function playBeep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.55);
    o.onended = () => void ctx.close().catch(() => {});
  } catch {
    /* sin audio: no pasa nada */
  }
}

/** Después de terminar: registrar las horas de la cita y mandar al cliente un resumen hecho con las notas. */
export function EndCard({ roomId, backHref }: { roomId: number; backHref?: string }) {
  const [data, setData] = useState<EndSummary | null | undefined>(undefined);
  const [minutes, setMinutes] = useState("");
  const [desc, setDesc] = useState("");
  const [billable, setBillable] = useState(true);
  const [summary, setSummary] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [mailStep, setMailStep] = useState<"idle" | "confirm">("idle");
  const [mailMsg, setMailMsg] = useState<{ ok?: string; error?: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void endSummaryAction(roomId).then((d) => {
      if (!alive) return;
      setData(d);
      if (d) {
        setMinutes(String(d.minutes));
        setDesc(d.description);
        setSummary(d.summary);
      }
    });
    return () => {
      alive = false;
    };
  }, [roomId]);

  if (!data) return null;
  const waHref = `${data.waHref.split("?")[0]}?text=${encodeURIComponent(summary)}`;
  return (
    <div className="mx-auto mt-4 max-w-xl space-y-4 text-left" data-testid="cierre-cita">
      <section className="card card-pad" aria-labelledby="h-horas">
        <h3 id="h-horas" className="font-serif text-lg font-semibold">
          ¿Registrar el tiempo de la cita?
        </h3>
        {data.logged || msg?.ok ? (
          <>
            <p className="mt-2 text-sm text-emerald-800" role="status" data-testid="horas-registradas">
              ✓ Las horas de esta cita ya están registradas en {data.matterNumber}.
            </p>
            <p className="mt-2 text-sm">
              <Link href={`/facturas/nueva?expediente=${data.matterId}`} className="btn-primary btn-sm inline-flex" data-testid="facturar-despues-cita">Facturar lo pendiente de este expediente</Link>
            </p>
          </>
        ) : (
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => setMsg(await logRoomHoursAction(roomId, Number(minutes), desc, billable)));
            }}
          >
            <p className="text-sm text-ink-600">La cita duró {data.minutes} {data.minutes === 1 ? "minuto" : "minutos"}. Puede ajustar el tiempo antes de registrarlo.</p>
            <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
              <label className="text-sm">
                <span className="label">Minutos</span>
                <input className="input" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} data-testid="horas-minutos" />
              </label>
              <label className="text-sm">
                <span className="label">Descripción</span>
                <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} data-testid="horas-descripcion" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={billable} onChange={(e) => setBillable(e.target.checked)} /> Facturable
            </label>
            <button className="btn-primary btn-sm" disabled={pending} data-testid="registrar-horas">
              {pending ? "Registrando…" : "Registrar horas"}
            </button>
            {msg?.error && (
              <p className="text-sm text-red-700" role="alert">
                {msg.error}
              </p>
            )}
          </form>
        )}
      </section>
      <section className="card card-pad" aria-labelledby="h-resumen">
        <h3 id="h-resumen" className="font-serif text-lg font-semibold">
          Resumen para el cliente
        </h3>
        <p className="mt-1 text-sm text-ink-600">Armado con sus notas de la cita. Edítelo antes de enviarlo.</p>
        <textarea className="input mt-2 text-sm" rows={8} value={summary} onChange={(e) => setSummary(e.target.value)} aria-label="Resumen para el cliente" data-testid="resumen-texto" />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={async () => setCopied(await copyText(summary))} data-testid="copiar-resumen">
            <Icon name="copiar" className="h-4 w-4" /> {copied ? "✓ Copiado" : "Copiar resumen"}
          </button>
          <a className="btn-secondary btn-sm inline-flex items-center gap-1.5" href={waHref} target="_blank" rel="noopener noreferrer" data-testid="resumen-whatsapp">
            <Icon name="enviar" className="h-4 w-4" /> {data.hasPhone ? "Enviar por WhatsApp al cliente" : "Enviar por WhatsApp"}
          </a>
        </div>
        <div className="mt-3 border-t border-ink-100 pt-3" data-testid="enviar-resumen">
          <div className="flex flex-wrap items-center gap-2">
            <form method="post" action={`/api/resumen-cita/${roomId}`} target="_blank">
              <input type="hidden" name="summary" value={summary} />
              <button className="btn-secondary btn-sm inline-flex items-center gap-1.5" data-testid="descargar-pdf">
                <Icon name="documentos" className="h-4 w-4" /> Descargar PDF
              </button>
            </form>
            {data.clientEmail && data.mailReady && mailStep === "idle" && !mailMsg?.ok && (
              <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={() => { setMailMsg(null); setMailStep("confirm"); }} data-testid="enviar-correo">
                <Icon name="enviar" className="h-4 w-4" /> Enviar por correo
              </button>
            )}
          </div>
          {mailStep === "confirm" && !mailMsg?.ok && (
            <div className="mt-2 rounded-md border border-brand-200 bg-brand-50 p-3 text-sm dark:bg-surface" role="group" aria-label="Confirmar el envío" data-testid="confirmar-correo">
              <p>Se enviará el resumen, con el PDF adjunto, a <strong>{data.clientEmail}</strong>. ¿Enviar?</p>
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn-primary btn-sm" disabled={pending} data-testid="confirmar-envio" onClick={() => start(async () => { const r = await emailSummaryAction(roomId, summary); setMailMsg(r); if (r.ok) setMailStep("idle"); })}>
                  {pending ? "Enviando…" : "Sí, enviar"}
                </button>
                <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => setMailStep("idle")}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          {mailMsg?.ok && (
            <p className="mt-2 text-sm text-emerald-800" role="status" data-testid="correo-enviado">
              ✓ {mailMsg.ok}
            </p>
          )}
          {mailMsg?.error && (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {mailMsg.error}
            </p>
          )}
          {!mailMsg?.ok && data.sentAt && <p className="mt-2 text-xs text-ink-600" data-testid="ya-enviado">Ya se envió por correo el {new Date(data.sentAt).toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" })}.</p>}
          {!data.clientEmail && <p className="mt-2 text-xs text-ink-600" data-testid="sin-correo">El cliente no tiene correo en su ficha: descargue el PDF o use WhatsApp.</p>}
          {data.clientEmail && !data.mailReady && <p className="mt-2 text-xs text-ink-600" data-testid="sin-smtp">El servidor aún no tiene el correo configurado: descargue el PDF o use WhatsApp.</p>}
        </div>
      </section>
      <FollowupTasks roomId={roomId} data={data} />
      <NextCall roomId={roomId} data={data} />
      {backHref && (
        <a className="btn-primary inline-flex" href={backHref}>
          Volver a las citas
        </a>
      )}
    </div>
  );
}
