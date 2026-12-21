import Link from "next/link";
import { Icon } from "@/components/icons";
import { confirmationLabel, formatWhen, untilText } from "@/lib/video-sched";
import type { UpcomingCall } from "@/lib/video-upcoming";

/** Citas en video de las próximas 48 horas (o en curso): cuándo son, si el cliente confirmó y un botón para entrar. */
export function VideoAlert({ calls }: { calls: UpcomingCall[] }) {
  const now = new Date();
  return (
    <section aria-labelledby="citas-video-titulo" className="card mb-5 border-l-4 border-l-emerald-600 p-4" data-testid="citas-proximas">
      <h2 id="citas-video-titulo" className="mb-2 flex items-center gap-2 font-semibold text-ink-900">
        <Icon name="camara" className="h-4 w-4" /> {calls.length === 1 ? "Tiene una cita en video próxima" : `Tiene ${calls.length} citas en video próximas`}
      </h2>
      <ul className="divide-y divide-ink-100">
        {calls.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="text-sm text-ink-900">
                <span className="font-medium">{formatWhen(c.scheduledAt)}</span> · {untilText(c.scheduledAt, now)} · {c.number} · {c.matterTitle}
              </p>
              <p className="text-xs text-ink-600">
                {c.guestHere ? <span className="badge-green">El cliente ya está en la sala</span> : c.confirmation === "confirmada" ? <span className="badge-green">{confirmationLabel(c.confirmation)}</span> : c.confirmation === "otra_hora" ? <span className="badge-amber">{confirmationLabel(c.confirmation)}{c.note ? `: «${c.note}»` : ""}</span> : <span className="badge-gray">{confirmationLabel(c.confirmation)}</span>}
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/expedientes/${c.matterId}/video`} className="btn-ghost btn-sm">
                Ver cita
              </Link>
              {/* <a> y no <Link>: la política de permisos (cámara) es del documento. */}
              <a href={`/video/${c.id}`} className="btn-primary btn-sm">
                Entrar a la sala
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
