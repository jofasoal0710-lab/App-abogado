"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

type Answer = "pendiente" | "confirmada" | "otra_hora";

/**
 * Lo que ve el cliente cuando abre su enlace antes de la hora: cuándo es la cita, cuándo se abre la sala y dos botones
 * para responder («confirmo» o «necesito otra hora»). La página se abre sola cuando llega el momento.
 */
export function CitaPronta({ when, opensAtText, opensAtMs, lawyer, minutes, initial }: { when: string; opensAtText: string; opensAtMs: number; lawyer: string; minutes: number; initial: Answer }) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer>(initial);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Se abre sola: un temporizador exacto para la hora de apertura y, por si el reloj del aparato anda mal, una revisión cada 20 s.
  useEffect(() => {
    const wait = opensAtMs - Date.now();
    const t = wait > 0 && wait < 2 ** 31 - 1 ? setTimeout(() => router.refresh(), wait + 500) : undefined;
    const i = setInterval(() => router.refresh(), 20_000);
    return () => {
      if (t) clearTimeout(t);
      clearInterval(i);
    };
  }, [opensAtMs, router]);

  async function send(a: "confirmo" | "otra_hora") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cita/responder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: a, note }) });
      const data = (await res.json().catch(() => ({}))) as { confirmation?: Answer; error?: string };
      if (!res.ok) setError(data.error ?? "No se pudo enviar su respuesta. Intente de nuevo.");
      else {
        setAnswer(data.confirmation ?? "pendiente");
        setAsking(false);
      }
    } catch {
      setError("No se pudo enviar su respuesta. Revise su conexión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card card-pad mx-auto max-w-xl" data-testid="cita-programada">
      <div className="flex items-start gap-3">
        <span className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700" aria-hidden>
          <Icon name="camara" className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm text-ink-500">Su cita en video con {lawyer}</p>
          <h2 className="font-serif text-xl font-semibold text-ink-900" data-testid="cita-cuando">{when}</h2>
          <p className="mt-1 text-sm text-ink-600">Duración prevista: unos {minutes} minutos.</p>
        </div>
      </div>
      <p className="mt-4 rounded-lg bg-ink-50 p-3 text-sm text-ink-700">
        La sala se abre a las <strong>{opensAtText}</strong>. Puede dejar esta página abierta: se abrirá sola cuando llegue el momento.
      </p>

      {answer === "confirmada" && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status" data-testid="cita-confirmada">
          <Icon name="check" className="h-4 w-4" /> Gracias, ya avisamos que usted asistirá.
        </p>
      )}
      {answer === "otra_hora" && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="cita-otra-hora">
          Ya avisamos que necesita otra hora. {lawyer} se pondrá en contacto con usted.
        </p>
      )}

      {answer === "pendiente" || asking ? (
        <div className="mt-4">
          {!asking ? (
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => void send("confirmo")} disabled={busy} data-testid="confirmo">
                Confirmo mi asistencia
              </button>
              <button className="btn-secondary" onClick={() => setAsking(true)} disabled={busy} data-testid="pedir-otra-hora">
                Necesito otra hora
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-sm">
                <span className="label">¿Qué hora le serviría? (opcional)</span>
                <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Por ejemplo: el jueves por la tarde" data-testid="nota-otra-hora" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => void send("otra_hora")} disabled={busy} data-testid="enviar-otra-hora">
                  Enviar
                </button>
                <button className="btn-ghost" onClick={() => setAsking(false)} disabled={busy}>
                  Volver
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {answer === "confirmada" && (
            <button className="btn-ghost btn-sm" onClick={() => setAsking(true)} data-testid="cambiar-respuesta">
              Ya no puedo / necesito otra hora
            </button>
          )}
          {answer === "otra_hora" && (
            <button className="btn-ghost btn-sm" onClick={() => void send("confirmo")} disabled={busy}>
              Mejor sí puedo a esa hora
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      {/* Descarga normal (no <Link>): es un archivo. */}
      <a className="btn-secondary mt-4 inline-flex items-center gap-2" href="/cita/ics" data-testid="agregar-calendario">
        <Icon name="enviar" className="h-4 w-4" /> Añadir a mi calendario
      </a>
      <p className="mt-4 text-xs text-ink-500">No necesita cuenta ni instalar nada: solo un teléfono o una computadora con cámara y micrófono.</p>
    </div>
  );
}
