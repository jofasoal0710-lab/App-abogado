import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { loadTimelineItems } from "@/lib/matter-timeline-db";
import { config } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { TIMELINE_KINDS, buildTimeline, groupByMonth, type TimelineKind } from "@/lib/matter-timeline";

const DOT: Record<TimelineKind, string> = {
  nota: "bg-ink-400",
  notificacion: "bg-amber-500",
  plazo: "bg-red-500",
  escrito: "bg-brand-600",
  documento: "bg-sky-500",
  horas: "bg-emerald-500",
  cobro: "bg-violet-500",
};


/** Todo lo que pasó en el expediente, por fecha. Solo lee lo que ya muestran las demás pestañas. */
export async function TimelineTab({ matterId, base, kind, seesBilling }: { matterId: number; base: string; kind: string | null; seesBilling: boolean }) {
  const all = await loadTimelineItems(matterId, base, seesBilling);
  const { items, counts } = buildTimeline(all, { kind });

  return (
    <div className="space-y-4">
      <nav aria-label="Filtrar la línea de tiempo" className="flex flex-wrap gap-2">
        <Link href={`${base}?tab=historial`} className={!kind ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={!kind ? "page" : undefined}>
          Todo ({all.length})
        </Link>
        {(Object.keys(TIMELINE_KINDS) as TimelineKind[])
          .filter((k) => counts[k] > 0)
          .map((k) => (
            <Link key={k} href={`${base}?tab=historial&tipo=${k}`} className={kind === k ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={kind === k ? "page" : undefined}>
              {TIMELINE_KINDS[k]} ({counts[k]})
            </Link>
          ))}
      </nav>
      {items.length === 0 ? (
        <div className="card">
          <EmptyState title="Todavía no hay nada en la línea de tiempo">Las notas, plazos, escritos, documentos y horas de este expediente aparecerán aquí por fecha.</EmptyState>
        </div>
      ) : (
        groupByMonth(items, config.locale).map((g) => (
          <section key={g.label} className="card" aria-label={g.label}>
            <h3 className="border-b border-ink-100 px-5 py-2 text-sm font-semibold text-ink-700">{g.label}</h3>
            <ol className="relative px-5 py-3">
              {g.items.map((i, n) => (
                <li key={`${i.kind}-${n}-${i.at.getTime()}`} className="relative flex gap-3 pb-3 last:pb-0">
                  <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[i.kind]} ${i.upcoming ? "ring-2 ring-offset-1 ring-ink-300" : ""}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      {i.href ? (
                        <Link className="link" href={i.href}>
                          {i.title}
                        </Link>
                      ) : (
                        i.title
                      )}
                      {i.done && <span className="ml-2 badge-green">Hecho</span>}
                      {i.upcoming && <span className="ml-2 badge-gray">Próximo</span>}
                    </p>
                    {i.detail && <p className="text-xs text-ink-600">{i.detail}</p>}
                  </div>
                  <time className="shrink-0 text-xs tabular-nums text-ink-500" dateTime={i.at.toISOString()}>
                    {formatDate(i.at)}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}
