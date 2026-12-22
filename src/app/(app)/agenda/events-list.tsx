import Link from "next/link";
import { ConfirmButton } from "@/components/form";
import { MoreMenu } from "@/components/more-menu";
import { Badge, EmptyState } from "@/components/ui";
import type { eventKindEnum } from "@/db/schema";
import { dayKey, daysUntil, formatDate, formatTime, todayISO } from "@/lib/dates";
import { countdown, URGENCY, urgencyOf } from "@/lib/deadlines";
import { eventKindLabels } from "@/lib/labels";
import { HEARING_MODES } from "@/lib/hearings";
import { deleteEventAction, deleteSeriesFromAction } from "./actions";
import { CompleteControl, PostponeButton } from "./complete-control";

export type EventRow = {
  id: number;
  title: string;
  kind: (typeof eventKindEnum.enumValues)[number];
  startsAt: Date;
  endsAt: Date | null;
  location: string | null;
  hearingType?: string | null;
  hearingMode?: string | null;
  meetingUrl?: string | null;
  completed: boolean;
  seriesId?: string | null;
  matterId: number | null;
  matterNumber: string | null;
  assignedName: string | null;
};

export function EventsList({
  rows,
  returnTo,
  showMatter = true,
  empty = "Sin eventos",
}: {
  rows: EventRow[];
  returnTo: string;
  showMatter?: boolean;
  empty?: string;
}) {
  if (rows.length === 0) return <EmptyState title={empty} />;
  const today = todayISO();
  return (
    <ul className="divide-y divide-ink-100">
      {rows.map((e) => {
        const days = daysUntil(e.startsAt);
        const urgency = urgencyOf(days, e.completed, e.kind);
        const u = URGENCY[urgency];
        return (
          <li key={e.id} className="relative flex flex-wrap items-start gap-3 py-3 pl-6 pr-5">
            <span className={`absolute inset-y-2 left-2 w-1 rounded-full ${u.bar}`} aria-hidden="true" />
            <CompleteControl id={e.id} completed={e.completed} matterId={e.matterId} title={e.title} />
            <div className="min-w-0 flex-1">
              <p className={e.completed ? "text-ink-500 line-through" : "font-medium text-ink-900"}>
                {e.title}
                {e.seriesId && <span className="badge-gray ml-2 align-middle" title="Evento de una serie que se repite">Se repite</span>}
                {e.kind === "audiencia" && e.hearingType && <span className="ml-2 text-xs font-normal text-ink-600">{e.hearingType}</span>}
                {e.kind === "audiencia" && e.hearingMode && <span className="badge-gray ml-2 align-middle">{HEARING_MODES[e.hearingMode as keyof typeof HEARING_MODES] ?? e.hearingMode}</span>}
              </p>
              <p className="mt-0.5 text-xs text-ink-500">
                {formatDate(e.startsAt)} · {formatTime(e.startsAt)}
                {e.endsAt && `–${formatTime(e.endsAt)}`}
                {!e.completed && (
                  <span className={`ml-1 ${urgency === "vencido" || urgency === "hoy" ? "font-semibold text-red-700" : urgency === "pronto" ? "font-medium text-amber-800" : ""}`}>
                    · {countdown(dayKey(e.startsAt), today, days, e.completed, e.kind)}
                  </span>
                )}
                {e.location && ` · ${e.location}`}
                {e.assignedName && ` · ${e.assignedName}`}
                {showMatter && e.matterId && e.matterNumber && (
                  <>
                    {" · "}
                    <Link className="link" href={`/expedientes/${e.matterId}`}>
                      {e.matterNumber}
                    </Link>
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {e.meetingUrl && !e.completed && (
                <a className="btn-primary btn-sm" href={e.meetingUrl} target="_blank" rel="noopener noreferrer">
                  Unirse
                </a>
              )}
              {!e.completed && (e.kind === "tarea" || e.kind === "reunion") && <PostponeButton id={e.id} title={e.title} />}
              <Badge kind="event" value={e.kind} label={eventKindLabels[e.kind]} />
              {e.kind === "audiencia" && e.matterId && (
                <Link className="btn-secondary btn-sm" href={`/agenda/${e.id}/hoja`} title="Datos del caso, plazos, normas y apuntes; recordatorio para el cliente">
                  Hoja de audiencia
                </Link>
              )}
              <Link className="btn-ghost btn-sm" href={`/agenda/${e.id}/editar?returnTo=${encodeURIComponent(returnTo)}`}>
                Editar
              </Link>
              <MoreMenu label={`Más acciones de «${e.title}»`}>
                <a className="btn-ghost btn-sm" href={`/api/agenda/${e.id}/ics`} aria-label={`Añadir «${e.title}» a mi calendario`}>
                  Añadir a mi calendario (.ics)
                </a>
                <form action={deleteEventAction.bind(null, e.id)}>
                  <ConfirmButton message="¿Eliminar este evento?" className="btn-ghost btn-sm text-red-700">
                    Borrar evento
                  </ConfirmButton>
                </form>
                {e.seriesId && (
                  <form action={deleteSeriesFromAction.bind(null, e.id)}>
                    <ConfirmButton message="¿Eliminar este evento y los siguientes de la serie que aún no están hechos?" className="btn-ghost btn-sm text-red-700">
                      Borrar este y los siguientes
                    </ConfirmButton>
                  </form>
                )}
              </MoreMenu>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
