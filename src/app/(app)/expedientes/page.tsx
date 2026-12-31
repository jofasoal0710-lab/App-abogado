import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { and, asc, count, desc, eq, gte, ilike, inArray, or, type SQL } from "drizzle-orm";
import { Badge, EmptyState, PageHeader, Pagination } from "@/components/ui";
import { db } from "@/db";
import { clients, events, matters, users } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { dayKey, daysUntil, formatDate, todayISO } from "@/lib/dates";
import { countdown, EXPIRING_KINDS, URGENCY, urgencyOf } from "@/lib/deadlines";
import { areaLabels, entries, matterStatusLabels } from "@/lib/labels";
import { likePattern, pageParam, qs } from "@/lib/search";
import { allTags, matterHasTag, tagsForMatters } from "@/lib/tags-db";
import { TagChips } from "@/components/tag-bar";
import { initialsOf, stageProgress } from "@/lib/stage-progress";
import { stageLabel } from "@/lib/stages";
import { areaAccent } from "@/lib/area-accent";

export const metadata: Metadata = { title: "Expedientes" };
const PAGE_SIZE = 20;

type Sp = { q?: string; estado?: string; area?: string; mios?: string; etiqueta?: string; page?: string; vista?: string };

export default async function MattersPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const estado = sp.estado ?? "activos";
  const area = sp.area ?? "";
  const mine = sp.mios === "1";
  const page = pageParam(sp.page);
  const cards = sp.vista === "tarjetas";

  const filters: (SQL | undefined)[] = [];
  if (q) {
    filters.push(
      or(
        ilike(matters.number, likePattern(q)),
        ilike(matters.title, likePattern(q)),
        ilike(clients.name, likePattern(q)),
        ilike(matters.courtCaseNumber, likePattern(q)),
        ilike(matters.opposingParty, likePattern(q)),
      ),
    );
  }
  if (estado === "activos") filters.push(inArray(matters.status, ["abierto", "en_curso", "en_espera"]));
  else if (estado in matterStatusLabels) filters.push(eq(matters.status, estado as keyof typeof matterStatusLabels));
  if (area in areaLabels) filters.push(eq(matters.area, area as keyof typeof areaLabels));
  if (mine) filters.push(eq(matters.responsibleId, user.id));
  const tagFilter = /^\d+$/.test(sp.etiqueta ?? "") ? Number(sp.etiqueta) : null;
  if (tagFilter) filters.push(matterHasTag(matters.id, tagFilter));
  filters.push(matterAccessSql(user, matters.id)); // confidencialidad
  const where = and(...filters);

  const [{ total }] = await db
    .select({ total: count() })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .where(where);

  const rows = await db
    .select({
      id: matters.id,
      number: matters.number,
      title: matters.title,
      area: matters.area,
      status: matters.status,
      stage: matters.stage,
      visibility: matters.visibility,
      openedAt: matters.openedAt,
      clientId: clients.id,
      clientName: clients.name,
      responsible: users.name,
    })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .leftJoin(users, eq(users.id, matters.responsibleId))
    .where(where)
    .orderBy(desc(matters.openedAt), desc(matters.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  // Próximo plazo de cada expediente de la página: lo primero pendiente (plazos y tareas vencidos incluidos,
  // que son lo más urgente; audiencias y reuniones solo si aún no pasaron).
  const startOfToday = new Date(new Date().setHours(0, 0, 0, 0));
  const ids = rows.map((r) => r.id);
  const pendingEvents = ids.length
    ? await db
        .select({ matterId: events.matterId, title: events.title, kind: events.kind, startsAt: events.startsAt })
        .from(events)
        .where(
          and(
            inArray(events.matterId, ids),
            eq(events.completed, false),
            or(inArray(events.kind, [...EXPIRING_KINDS]), gte(events.startsAt, startOfToday)),
          ),
        )
        .orderBy(asc(events.startsAt))
    : [];
  const nextByMatter = new Map<number, (typeof pendingEvents)[number]>();
  for (const e of pendingEvents) if (e.matterId && !nextByMatter.has(e.matterId)) nextByMatter.set(e.matterId, e);
  const today = todayISO();
  const [tagOptions, tagsByMatter] = await Promise.all([allTags(), tagsForMatters(ids)]);

  const filterParams = { q, estado, area, mios: mine ? "1" : "", etiqueta: tagFilter ? String(tagFilter) : "", vista: cards ? "tarjetas" : "" };

  return (
    <>
      <PageHeader
        title="Expedientes"
        subtitle={`${total} ${total === 1 ? "expediente" : "expedientes"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-ink-200 bg-surface p-0.5" role="group" aria-label="Forma de ver la lista" data-testid="vista-lista">
              <Link href={`/expedientes${qs({ ...filterParams, vista: "" })}`} aria-current={cards ? undefined : "true"} className={`rounded-md px-3 py-1 text-sm font-medium ${cards ? "text-ink-700 hover:bg-ink-100" : "bg-brand-700 text-white"}`}>Lista</Link>
              <Link href={`/expedientes${qs({ ...filterParams, vista: "tarjetas" })}`} aria-current={cards ? "true" : undefined} className={`rounded-md px-3 py-1 text-sm font-medium ${cards ? "bg-brand-700 text-white" : "text-ink-700 hover:bg-ink-100"}`} data-testid="ver-tarjetas">Tarjetas</Link>
            </div>
            <Link href="/expedientes/tablero" className="btn-secondary" data-testid="ver-tablero">Tablero por etapa</Link>
            <Link href="/expedientes/analizar-demanda" className="btn-secondary" data-testid="analizar-demanda-recibida">Analizar una demanda</Link>
            <Link href="/expedientes/solicitudes" className="btn-secondary" data-testid="ver-solicitudes-acceso">Pedidos de acceso</Link>
            <Link href="/expedientes/nuevo" className="btn-primary">
              <Icon name="mas" className="h-4 w-4" />Nuevo expediente
            </Link>
          </div>
        }
      />

      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <input
          className="input max-w-xs"
          type="search"
          name="q"
          aria-label="Buscar expedientes"
          defaultValue={q}
          placeholder="Nº, título, cliente, procedimiento…"
        />
        <select className="input w-auto" name="estado" defaultValue={estado} aria-label="Estado">
          <option value="activos">Activos</option>
          <option value="todos">Todos los estados</option>
          {entries(matterStatusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select className="input w-auto" name="area" defaultValue={area} aria-label="Área">
          <option value="">Todas las áreas</option>
          {entries(areaLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {tagOptions.length > 0 && (
          <select className="input w-auto" name="etiqueta" defaultValue={tagFilter ? String(tagFilter) : ""} aria-label="Etiqueta">
            <option value="">Todas las etiquetas</option>
            {tagOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm text-ink-700">
          <input type="checkbox" name="mios" value="1" defaultChecked={mine} />
          Solo los míos
        </label>
        <button className="btn-secondary">Filtrar</button>
        {(q || area || mine || tagFilter || estado !== "activos") && (
          <Link href="/expedientes" className="btn-ghost">
            Limpiar
          </Link>
        )}
      </form>

      <div tabIndex={0} className="card overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title="No hay expedientes con estos filtros">
            <Link href="/expedientes/nuevo" className="link">
              Crear un expediente
            </Link>
          </EmptyState>
        ) : (
          cards ? (
            <ul className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="expedientes-tarjetas">
              {rows.map((m) => {
                const e = nextByMatter.get(m.id);
                const days = e ? daysUntil(e.startsAt) : 0;
                const u = e ? urgencyOf(days, false, e.kind) : null;
                return (
                  <li key={m.id}>
                    <Link href={`/expedientes/${m.id}`} className={`lift flex h-full flex-col gap-2 rounded-xl border border-ink-200 border-l-4 bg-surface p-3 hover:border-brand-300 ${areaAccent(m.area).border}`}>
                      <span className="flex items-center justify-between gap-2 text-xs text-ink-600">
                        <span className="whitespace-nowrap font-medium">{m.number}</span>
                        <Badge kind="matter" value={m.status} label={matterStatusLabels[m.status]} />
                      </span>
                      <span className="font-serif text-base font-semibold text-ink-900">{m.title}</span>
                      <span className="text-sm text-ink-700">{m.clientName} · {areaLabels[m.area]}</span>
                      <StageBar stage={m.stage} />
                      <span className="mt-auto flex items-center justify-between gap-2 border-t border-ink-100 pt-2 text-xs">
                        <span className="flex items-center gap-1.5 text-ink-700">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[0.65rem] font-semibold text-brand-800" aria-hidden="true">{initialsOf(m.responsible)}</span>
                          {m.responsible ?? "Sin asignar"}
                        </span>
                        {e && u ? (
                          <span className={u === "vencido" || u === "hoy" ? "font-semibold text-red-700" : u === "pronto" ? "font-medium text-amber-800" : "text-ink-600"}>{countdown(dayKey(e.startsAt), today, days, false, e.kind)}</span>
                        ) : (
                          <span className="text-ink-500">Sin plazos</span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Expediente</th>
                <th>Cliente</th>
                <th>Área</th>
                <th>Responsable</th>
                <th>Próximo plazo</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="row-link">
                  <td>
                    <Link href={`/expedientes/${m.id}`} className="link">
                      {m.number}
                    </Link>
                    {m.visibility === "restringido" && <span className="badge-amber ml-2">Restringido</span>}
                    {m.visibility === "confidencial" && <span className="badge-red ml-2">Confidencial</span>}
                    <span className="block max-w-xs text-ink-700">{m.title}</span>
                    <StageBar stage={m.stage} />
                    <TagChips tags={tagsByMatter.get(m.id) ?? []} />
                  </td>
                  <td>
                    <Link href={`/clientes/${m.clientId}`} className="hover:underline">
                      {m.clientName}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${areaAccent(m.area).dot}`} aria-hidden="true" />{areaLabels[m.area]}</span></td>
                  <td className="whitespace-nowrap">{m.responsible ? <span className="flex items-center gap-2"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800" aria-hidden="true">{initialsOf(m.responsible)}</span>{m.responsible}</span> : "—"}</td>
                  <td>
                    {(() => {
                      const e = nextByMatter.get(m.id);
                      if (!e) return <span className="text-ink-500">—</span>;
                      const days = daysUntil(e.startsAt);
                      const u = urgencyOf(days, false, e.kind);
                      return (
                        <span className="flex min-w-40 items-start gap-2">
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${URGENCY[u].dot}`} aria-hidden="true" />
                          <span>
                            <span className="block max-w-56 truncate text-ink-800" title={e.title}>{e.title}</span>
                            <span className={`block text-xs ${u === "vencido" || u === "hoy" ? "font-semibold text-red-700" : u === "pronto" ? "font-medium text-amber-800" : "text-ink-500"}`}>
                              {formatDate(e.startsAt)} · {countdown(dayKey(e.startsAt), today, days, false, e.kind)}
                            </span>
                          </span>
                        </span>
                      );
                    })()}
                  </td>
                  <td>
                    <Badge kind="matter" value={m.status} label={matterStatusLabels[m.status]} />
                    <span className="mt-1 block text-xs text-ink-500">desde {formatDate(m.openedAt)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => `/expedientes${qs({ ...filterParams, page: p })}`} />
      </div>
    </>
  );
}

/** Barra fina con el avance por etapa y su nombre. Sin etapa, queda vacía y lo dice. */
function StageBar({ stage }: { stage: string | null }) {
  const pct = Math.round(stageProgress(stage) * 100);
  return (
    <span className="mt-1.5 flex max-w-56 items-center gap-2" data-testid="barra-etapa" data-stage={stage ?? ""}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-200" role="img" aria-label={`Etapa: ${stageLabel(stage)}`}>
        <span className="block h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs text-ink-600">{stageLabel(stage)}</span>
    </span>
  );
}
