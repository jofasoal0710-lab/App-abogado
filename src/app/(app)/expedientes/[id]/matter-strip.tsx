import Link from "next/link";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { db } from "@/db";
import { events } from "@/db/schema";
import { dayKey, daysUntil, formatTime, todayISO } from "@/lib/dates";
import { countdown, URGENCY, urgencyOf } from "@/lib/deadlines";
import { eventKindLabels } from "@/lib/labels";
import { initialsOf, stageSteps } from "@/lib/stage-progress";
import { appLocale } from "@/lib/locale";

/**
 * Franja de estado del expediente: en qué etapa va, lo próximo que vence o se celebra, y quién lo lleva.
 * Se lee de un vistazo, antes de entrar a las pestañas.
 */
export async function MatterStrip({ matterId, stage, responsible, canEditStage }: { matterId: number; stage: string | null; responsible: string | null; canEditStage: boolean }) {
  const now = new Date();
  const next = await db
    .select({ id: events.id, title: events.title, kind: events.kind, startsAt: events.startsAt })
    .from(events)
    .where(and(eq(events.matterId, matterId), eq(events.completed, false), gte(events.startsAt, new Date(now.getTime() - 86_400_000)), inArray(events.kind, ["plazo", "audiencia", "reunion"])))
    .orderBy(asc(events.startsAt))
    .limit(3);
  const steps = stageSteps(stage);
  const today = todayISO();
  return (
    <section className="card mb-4 p-3 sm:p-4" aria-label="Estado del expediente" data-testid="franja-expediente">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
            Etapa del proceso
            {canEditStage && (
              <Link href="/expedientes/tablero" className="font-normal normal-case text-brand-700 underline-offset-2 hover:underline">
                {stage ? "Cambiar en el tablero" : "Elegir en el tablero"}
              </Link>
            )}
          </p>
          <ol className="flex items-center" data-testid="etapas">
            {steps.map((s, i) => (
              <li key={s.key} className="flex min-w-0 flex-1 items-center last:flex-none" aria-current={s.state === "actual" ? "step" : undefined}>
                <span className="flex flex-col items-center gap-1">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs font-semibold ${s.state === "hecha" ? "border-brand-600 bg-brand-600 text-white" : s.state === "actual" ? "border-brand-600 bg-surface text-brand-700 ring-4 ring-brand-100" : "border-ink-300 bg-surface text-ink-400"}`}
                    data-state={s.state}
                  >
                    {s.state === "hecha" ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <span className={`hidden text-xs sm:block ${s.state === "actual" ? "font-semibold text-ink-900" : "text-ink-500"}`}>{s.label}</span>
                </span>
                {i < steps.length - 1 && <span className={`mx-1 mb-5 h-0.5 min-w-3 flex-1 rounded sm:mb-5 ${s.state === "hecha" ? "bg-brand-600" : "bg-ink-200"}`} aria-hidden="true" />}
              </li>
            ))}
          </ol>
          <p className="mt-1 text-sm font-medium text-ink-900 sm:hidden">{steps.find((s) => s.state === "actual")?.label ?? "Sin etapa"}</p>
        </div>

        <div className="min-w-0 basis-72">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">Lo próximo</p>
          {next.length === 0 ? (
            <p className="text-sm text-ink-600" data-testid="franja-sin-proximos">
              Nada pendiente en la agenda de este caso.
            </p>
          ) : (
            <ul className="space-y-1.5" data-testid="franja-proximos">
              {next.map((e) => {
                const days = daysUntil(e.startsAt);
                const u = urgencyOf(days, false, e.kind);
                return (
                  <li key={e.id} className="flex items-start gap-2 text-sm">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${URGENCY[u].dot}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="font-medium text-ink-900">{e.title}</span>
                      <span className="text-ink-600">
                        {" "}
                        · {eventKindLabels[e.kind]} · {new Date(e.startsAt).toLocaleDateString(appLocale(), { day: "numeric", month: "short" }).replace(".", "")} {formatTime(e.startsAt)} · {countdown(dayKey(e.startsAt), today, days, false, e.kind)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5" data-testid="franja-responsable">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white" aria-hidden="true">
            {initialsOf(responsible)}
          </span>
          <span className="text-sm">
            <span className="block text-xs font-semibold uppercase tracking-wide text-ink-500">Lo lleva</span>
            <span className="font-medium text-ink-900">{responsible ?? "Sin asignar"}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
