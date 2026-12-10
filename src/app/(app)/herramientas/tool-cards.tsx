"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { filterTools, getTool, TOOL_AREAS, TOOLS, type Tool, type ToolArea } from "@/lib/tools-catalog";
import { toggleToolFavoriteAction } from "./actions";

/** ★ para marcar o quitar una favorita. */
export function FavoriteStar({ id, on, onChange, size = "md" }: { id: string; on: boolean; onChange?: (favs: string[]) => void; size?: "md" | "lg" }) {
  const [pending, start] = useTransition();
  const [local, setLocal] = useState(on);
  const tool = getTool(id);
  const label = local ? `Quitar «${tool?.title}» de favoritas` : `Marcar «${tool?.title}» como favorita`;
  return (
    <button
      type="button"
      aria-pressed={local}
      aria-label={label}
      title={local ? "Quitar de favoritas" : "Marcar como favorita"}
      disabled={pending}
      data-testid="favorita"
      onClick={() => {
        setLocal((v) => !v);
        start(async () => {
          const favs = await toggleToolFavoriteAction(id);
          setLocal(favs.includes(id));
          onChange?.(favs);
        });
      }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full transition hover:bg-ink-100 focus-visible:outline-2 ${size === "lg" ? "h-10 w-10 text-2xl" : "h-9 w-9 text-xl"} ${local ? "text-amber-500" : "text-ink-400 hover:text-ink-600"}`}
    >
      <span aria-hidden="true">{local ? "★" : "☆"}</span>
    </button>
  );
}

function ToolCard({ tool, fav, onFav, q }: { tool: Tool; fav: boolean; onFav: (favs: string[]) => void; q: string }) {
  return (
    <li className="card relative flex flex-col p-4 transition hover:border-brand-300 hover:shadow-md" data-testid="tarjeta-herramienta" data-tool={tool.id}>
      <div className="flex items-start justify-between gap-2">
        <span className="badge-blue">{TOOL_AREAS[tool.area]}</span>
        <span className="relative z-10 -mr-1 -mt-1">
          <FavoriteStar key={String(fav)} id={tool.id} on={fav} onChange={onFav} />
        </span>
      </div>
      <h3 className="mt-2 font-serif text-base font-semibold text-ink-900">
        {/* El enlace cubre toda la tarjeta (la estrella queda por encima). */}
        <Link href={`/herramientas?h=${tool.id}${q}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
          {tool.title}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-ink-600">{tool.summary}</p>
    </li>
  );
}

function Grid({ tools, favs, onFav, q = "" }: { tools: Tool[]; favs: string[]; onFav: (f: string[]) => void; q?: string }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {tools.map((t) => (
        <ToolCard key={t.id} tool={t} fav={favs.includes(t.id)} onFav={onFav} q={q} />
      ))}
    </ul>
  );
}

/** Portada de Herramientas: buscador, materias, recientes, favoritas y el resto plegado. */
export function ToolsHome({ favorites, recent, matterId }: { favorites: string[]; recent: string[]; matterId?: number }) {
  const qs = matterId ? `&expediente=${matterId}` : "";
  const [favs, setFavs] = useState(favorites);
  const [q, setQ] = useState("");
  const [area, setArea] = useState<ToolArea | "">("");
  // Si se marcan favoritas en esta visita, las demás siguen a la vista para poder marcar otra.
  const [restOpen, setRestOpen] = useState(false);
  const onFav = (f: string[]) => {
    setFavs(f);
    setRestOpen(true);
  };
  const filtering = q.trim() !== "" || area !== "";
  const found = useMemo(() => filterTools(q, area), [q, area]);
  const favTools = favs.map(getTool).filter((t): t is Tool => !!t);
  const rest = TOOLS.filter((t) => !favs.includes(t.id));
  const recentTools = recent.map(getTool).filter((t): t is Tool => !!t);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <input
          className="input max-w-xl"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="¿Qué necesitas calcular? (cesantía, pensión, boleta, prescripción…)"
          aria-label="Buscar una herramienta"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por materia">
          {(["", ...Object.keys(TOOL_AREAS)] as (ToolArea | "")[]).map((a) => (
            <button key={a || "todas"} type="button" aria-pressed={area === a} onClick={() => setArea(a)} className={area === a ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
              {a ? TOOL_AREAS[a] : "Todas"}
            </button>
          ))}
        </div>
      </div>

      {filtering ? (
        <section aria-label="Resultados">
          {found.length ? (
            <Grid tools={found} favs={favs} onFav={onFav} q={qs} />
          ) : (
            <p className="text-sm text-ink-600">Ninguna herramienta coincide. Prueba con otra palabra o elige «Todas».</p>
          )}
        </section>
      ) : (
        <>
          {recentTools.length > 0 && (
            <section aria-labelledby="h-recientes">
              <h2 id="h-recientes" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
                Usadas recientemente
              </h2>
              <div className="flex flex-wrap gap-2">
                {recentTools.map((t) => (
                  <Link key={t.id} href={`/herramientas?h=${t.id}${qs}`} className="btn-secondary btn-sm" data-testid="reciente">
                    {t.title}
                  </Link>
                ))}
              </div>
            </section>
          )}
          {favTools.length > 0 ? (
            <>
              <section aria-labelledby="h-favoritas">
                <h2 id="h-favoritas" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Mis favoritas
                </h2>
                <Grid tools={favTools} favs={favs} onFav={onFav} q={qs} />
              </section>
              {rest.length > 0 && (
                <details className="group" data-testid="mas-herramientas" open={restOpen} onToggle={(e) => setRestOpen(e.currentTarget.open)}>
                  <summary className="cursor-pointer list-none text-sm font-medium text-brand-700 hover:underline">
                    <span className="group-open:hidden">▸ Más herramientas ({rest.length})</span>
                    <span className="hidden group-open:inline">▾ Ocultar las demás herramientas</span>
                  </summary>
                  <div className="mt-3">
                    <Grid tools={rest} favs={favs} onFav={onFav} q={qs} />
                  </div>
                </details>
              )}
            </>
          ) : (
            <section aria-labelledby="h-todas">
              <h2 id="h-todas" className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-500">
                Todas las herramientas
              </h2>
              <p className="mb-3 text-sm text-ink-600">Marca con ☆ las que más uses: quedarán arriba y el resto, plegado.</p>
              <Grid tools={TOOLS} favs={favs} onFav={onFav} q={qs} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
