"use client";

import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import {
  groupTray,
  trayBasisText,
  traySummary,
  type TrayItem,
} from "@/lib/citation-tray";
import {
  addArticlesToTrayAction,
  addManualToTrayAction,
  citeTrayInMatterAction,
  clearTrayAction,
  explorerArticlesAction,
  explorerCatalogAction,
  explorerOutlineAction,
  explorerSearchAction,
  getTrayAction,
  moveTrayItemAction,
  removeArticleFromTrayAction,
  removeFromTrayAction,
  setTrayNoteAction,
  trayMattersAction,
  trayTextAction,
  type ExplorerArea,
  type ExplorerArticle,
  type ExplorerLaw,
  type TrayResult,
} from "./bandeja-actions";

/* ───────────── Estado compartido de la bandeja (una sola copia en la página) ───────────── */

let trayState: TrayItem[] | null = null;
let loading = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function setTray(t: TrayItem[]) {
  trayState = t;
  emit();
}
function subscribe(l: () => void) {
  listeners.add(l);
  if (trayState === null && !loading) {
    loading = true;
    getTrayAction()
      .then(setTray)
      .catch(() => setTray([]))
      .finally(() => (loading = false));
  }
  return () => listeners.delete(l);
}
const EMPTY: TrayItem[] = [];

/** La bandeja de la persona (se carga una vez y se comparte entre todos los botones de la página). */
export function useTray() {
  const tray = useSyncExternalStore(
    subscribe,
    () => trayState ?? EMPTY,
    () => EMPTY,
  );
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{
    error?: string;
    ok?: string;
  } | null>(null);
  const run = useCallback((fn: () => Promise<TrayResult>) => {
    start(async () => {
      const r = await fn();
      setTray(r.tray);
      setMessage(r.error || r.ok ? { error: r.error, ok: r.ok } : null);
    });
  }, []);
  return { tray, pending, run, message, setMessage };
}

const keyOf = (normKey: string | null, article: string | null) =>
  `${normKey ?? ""}|${article ?? ""}`;

/** «Agregar» / «✓ Agregado» de un artículo. Pulsar otra vez lo quita de la bandeja. */
export function TrayAddButton({
  normKey,
  article,
  className = "",
}: {
  normKey: string;
  article: string;
  className?: string;
}) {
  const { tray, run, pending, message } = useTray();
  const added = tray.some(
    (t) => keyOf(t.normKey, t.article) === keyOf(normKey, article),
  );
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        className={`${added ? "btn-secondary" : "btn-primary"} btn-sm ${className}`}
        aria-pressed={added}
        disabled={pending}
        onClick={() =>
          run(() =>
            added
              ? removeArticleFromTrayAction(normKey, article)
              : addArticlesToTrayAction(normKey, [article]),
          )
        }
        title={added ? "Quitar de la bandeja" : "Agregar a la bandeja"}
      >
        {added ? "✓ Agregado" : "+ Agregar"}
      </button>
      {message?.error && (
        <span className="mt-1 text-xs text-red-700">{message.error}</span>
      )}
    </span>
  );
}

/* ───────────────────────────── Explorador ───────────────────────────── */

export type ExplorerContext =
  | { kind: "matter"; matterId: number; matterLabel?: string }
  | { kind: "writing"; onInsert: (text: string) => void }
  | { kind: "free" };

type View =
  | { kind: "home" }
  | { kind: "search"; q: string; normKey?: string; lawName?: string }
  | { kind: "law"; normKey: string; name: string }
  | {
      kind: "range";
      normKey: string;
      name: string;
      from: number;
      to: number;
      title: string;
      focus?: string;
    };

const STACK_KEY = "explorador-normas";
function readStack(): View[] {
  try {
    const s = JSON.parse(sessionStorage.getItem(STACK_KEY) ?? "null");
    if (Array.isArray(s) && s.length && s[0]?.kind === "home")
      return s.slice(0, 20);
  } catch {
    /* sin almacenamiento */
  }
  return [{ kind: "home" }];
}

/** Botón que abre el explorador (en el expediente, en un escrito o en Normativa). */
export function OpenExplorerButton({
  context,
  label = "Buscar y agregar normas",
  className = "btn-primary",
}: {
  context: ExplorerContext;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { tray } = useTray();
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        data-testid="abrir-explorador"
      >
        {label}
        {tray.length > 0 && (
          <span className="ml-1.5 rounded-full bg-white/25 px-1.5 text-xs tabular-nums ring-1 ring-current/30">
            {tray.length}
          </span>
        )}
      </button>
      {open && <LawExplorer context={context} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Barra fija de la bandeja en las pantallas de Normativa (solo si hay algo en ella). */
export function TrayDock() {
  const { tray } = useTray();
  const [open, setOpen] = useState(false);
  if (tray.length === 0 && !open) return null;
  return (
    <>
      {!open && (
        <div
          className="no-print fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(34rem,calc(100vw-2rem))] items-center justify-between gap-3 rounded-xl border border-ink-200 bg-surface px-4 py-2.5 shadow-lg"
          data-testid="bandeja-dock"
        >
          <p className="text-sm text-ink-800">
            <span className="font-semibold">Bandeja:</span> {traySummary(tray)}
          </p>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => setOpen(true)}
          >
            Ver bandeja
          </button>
        </div>
      )}
      {open && (
        <LawExplorer
          context={{ kind: "free" }}
          onClose={() => setOpen(false)}
          startWithTray
        />
      )}
    </>
  );
}

export function LawExplorer({
  context,
  onClose,
  startWithTray = false,
}: {
  context: ExplorerContext;
  onClose: () => void;
  startWithTray?: boolean;
}) {
  const [stack, setStack] = useState<View[]>(() =>
    typeof window === "undefined" ? [{ kind: "home" }] : readStack(),
  );
  const [showTray, setShowTray] = useState(startWithTray);
  const view = stack[stack.length - 1];
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STACK_KEY, JSON.stringify(stack));
    } catch {
      /* sin almacenamiento */
    }
    ref.current
      ?.querySelector<HTMLElement>("[data-scroll]")
      ?.scrollTo({ top: 0 });
  }, [stack]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const push = (v: View) => {
    setShowTray(false);
    setStack((s) => [...s, v]);
  };
  const goTo = (i: number) => {
    setShowTray(false);
    setStack((s) => s.slice(0, i + 1));
  };

  const crumbs = stack.map((v) =>
    v.kind === "home"
      ? "Todas las normas"
      : v.kind === "law"
        ? v.name
        : v.kind === "range"
          ? v.title
          : v.normKey
            ? `Buscar «${v.q}»`
            : `Búsqueda «${v.q}»`,
  );

  return createPortal(
    // En un portal: el explorador puede abrirse desde dentro del formulario de un escrito, y sus propios
    // formularios (buscar, norma a mano) no deben enviar ese escrito. onSubmit corta también la burbuja de React.
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink-900/40"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onSubmit={(e) => e.stopPropagation()}
    >
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Explorador de normas"
        className="drawer-enter flex h-full w-full max-w-3xl flex-col border-l border-ink-200 bg-surface shadow-2xl"
        data-testid="explorador"
      >
        <header className="border-b border-ink-100 px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold">
              Buscar y agregar normas
            </h2>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={onClose}
              aria-label="Cerrar el explorador"
            >
              ✕
            </button>
          </div>
          {!showTray && (
            <nav
              aria-label="Ruta"
              className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm"
            >
              {stack.length > 1 && (
                <button
                  type="button"
                  className="btn-secondary btn-sm mr-2"
                  onClick={() => goTo(stack.length - 2)}
                  data-testid="explorador-volver"
                >
                  ← Volver
                </button>
              )}
              {crumbs.map((c, i) => (
                <span key={i} className="flex items-center gap-1">
                  {i > 0 && <span className="text-ink-400">›</span>}
                  {i < crumbs.length - 1 ? (
                    <button
                      type="button"
                      className="link max-w-[14rem] truncate"
                      onClick={() => goTo(i)}
                      title={c}
                    >
                      {c}
                    </button>
                  ) : (
                    <span
                      className="max-w-[18rem] truncate font-medium text-ink-800"
                      title={c}
                      aria-current="page"
                    >
                      {c}
                    </span>
                  )}
                </span>
              ))}
            </nav>
          )}
        </header>

        <div data-scroll className="min-h-0 flex-1 overflow-y-auto">
          {showTray ? (
            <TrayPanel
              context={context}
              onDone={onClose}
              onBack={() => setShowTray(false)}
            />
          ) : view.kind === "home" ? (
            <HomeView push={push} />
          ) : view.kind === "search" ? (
            <SearchView
              key={`${view.normKey ?? ""}|${view.q}`}
              view={view}
              push={push}
            />
          ) : view.kind === "law" ? (
            <LawView key={view.normKey} view={view} push={push} />
          ) : (
            <RangeView
              key={`${view.normKey}|${view.from}|${view.to}`}
              view={view}
            />
          )}
        </div>

        <TrayFooter showTray={showTray} setShowTray={setShowTray} />
      </aside>
    </div>,
    document.body,
  );
}

/* ─────────────── Vistas ─────────────── */

function SearchBox({
  placeholder,
  onSearch,
  initial = "",
  label,
}: {
  placeholder: string;
  onSearch: (q: string) => void;
  initial?: string;
  label: string;
}) {
  const [q, setQ] = useState(initial);
  return (
    <form
      className="flex gap-2"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) onSearch(q.trim());
      }}
    >
      <input
        className="input"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoFocus
      />
      <button className="btn-primary">Buscar</button>
    </form>
  );
}

function HomeView({ push }: { push: (v: View) => void }) {
  const [areas, setAreas] = useState<ExplorerArea[] | null>(null);
  useEffect(() => {
    let live = true;
    explorerCatalogAction().then((a) => live && setAreas(a));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="space-y-5 p-4 sm:p-5">
      <SearchBox
        label="Buscar en todas las normas"
        placeholder="«pensión provisional», «168 familia», «7654», «código de trabajo»…"
        onSearch={(q) => push({ kind: "search", q })}
      />
      <p className="text-xs text-ink-500">
        Busca por palabras o por artículo y ley. También puedes abrir una ley y
        recorrerla por capítulos.
      </p>
      {!areas && <p className="text-sm text-ink-500">Cargando las normas…</p>}
      {areas?.map((a) => (
        <section key={a.area}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
            {a.label}
          </h3>
          <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {a.laws.map((l) => (
              <LawRow key={l.key} law={l} push={push} />
            ))}
          </ul>
        </section>
      ))}
      {areas && <ManualNormForm />}
    </div>
  );
}

function LawRow({ law, push }: { law: ExplorerLaw; push: (v: View) => void }) {
  const [adding, setAdding] = useState(false);
  const [arts, setArts] = useState("");
  const { run, pending, message } = useTray();
  const title = `${law.name}${law.number ? ` (Ley ${law.number})` : ""}`;
  return (
    <li className="px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {law.loaded ? (
          <button
            type="button"
            className="text-left text-sm font-medium text-brand-700 hover:underline"
            onClick={() =>
              push({ kind: "law", normKey: law.key, name: law.name })
            }
          >
            {title}
          </button>
        ) : (
          <span className="text-sm text-ink-800">{title}</span>
        )}
        <span className="flex items-center gap-2 text-xs text-ink-500">
          {law.loaded ? (
            <>
              {law.count} artículos
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  push({ kind: "law", normKey: law.key, name: law.name })
                }
              >
                Abrir
              </button>
            </>
          ) : (
            <>
              Sin texto en la app
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setAdding((v) => !v)}
                aria-expanded={adding}
              >
                Agregar cita
              </button>
            </>
          )}
        </span>
      </div>
      {adding && (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() =>
              addArticlesToTrayAction(
                law.key,
                arts.trim() ? [arts.trim()] : [],
              ),
            );
            setArts("");
            setAdding(false);
          }}
        >
          <input
            className="input max-w-xs"
            value={arts}
            onChange={(e) => setArts(e.target.value)}
            placeholder="Artículos (p. ej. 2 y 5); vacío = la ley entera"
            aria-label={`Artículos de ${law.name}`}
          />
          <button className="btn-primary btn-sm" disabled={pending}>
            Agregar
          </button>
        </form>
      )}
      {message?.error && (
        <p className="mt-1 text-xs text-red-700">{message.error}</p>
      )}
    </li>
  );
}

function ManualNormForm() {
  const [open, setOpen] = useState(false);
  const { run, pending, message } = useTray();
  if (!open)
    return (
      <button
        type="button"
        className="btn-secondary btn-sm"
        onClick={() => setOpen(true)}
      >
        + Una norma que no está en la lista (reglamento, decreto, voto…)
      </button>
    );
  return (
    <form
      className="space-y-3 rounded-lg border border-ink-200 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() =>
          addManualToTrayAction({
            name: String(f.get("name") ?? ""),
            number: String(f.get("number") ?? ""),
            articles: String(f.get("articles") ?? ""),
            note: String(f.get("note") ?? ""),
          }),
        );
        e.currentTarget.reset();
      }}
    >
      <p className="text-sm font-medium text-ink-800">Norma escrita a mano</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block sm:col-span-2">
          <span className="label">Nombre</span>
          <input
            className="input"
            name="name"
            maxLength={300}
            required
            placeholder="Reglamento, decreto, voto…"
          />
        </label>
        <label className="block">
          <span className="label">N.º de ley</span>
          <input className="input" name="number" maxLength={30} />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Artículos</span>
          <input
            className="input"
            name="articles"
            maxLength={200}
            placeholder="1, 2 y 45 · 31 al 35"
          />
        </label>
        <label className="block">
          <span className="label">Nota (opcional)</span>
          <input className="input" name="note" maxLength={1000} />
        </label>
      </div>
      {message?.error && (
        <p className="text-xs text-red-700">{message.error}</p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={() => setOpen(false)}
        >
          Cerrar
        </button>
        <button className="btn-primary btn-sm" disabled={pending}>
          Agregar a la bandeja
        </button>
      </div>
    </form>
  );
}

function SearchView({
  view,
  push,
}: {
  view: Extract<View, { kind: "search" }>;
  push: (v: View) => void;
}) {
  const [res, setRes] = useState<{
    laws: ExplorerLaw[];
    articles: ExplorerArticle[];
  } | null>(null);
  useEffect(() => {
    let live = true;
    explorerSearchAction(view.q, view.normKey).then((r) => live && setRes(r));
    return () => {
      live = false;
    };
  }, [view.q, view.normKey]);
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <SearchBox
        key={view.q}
        initial={view.q}
        label={
          view.lawName
            ? `Buscar en ${view.lawName}`
            : "Buscar en todas las normas"
        }
        placeholder={
          view.lawName
            ? "Número de artículo o palabras"
            : "Palabras, artículo y ley, o número de ley"
        }
        onSearch={(q) =>
          push({
            kind: "search",
            q,
            normKey: view.normKey,
            lawName: view.lawName,
          })
        }
      />
      {!res && <p className="text-sm text-ink-500">Buscando…</p>}
      {res && res.laws.length === 0 && res.articles.length === 0 && (
        <p className="text-sm text-ink-600">
          Sin resultados. Prueba con otras palabras o con el número y la ley:
          «28 trabajo».
        </p>
      )}
      {res && res.laws.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
            Normas
          </h3>
          <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {res.laws.map((l) => (
              <LawRow key={l.key} law={l} push={push} />
            ))}
          </ul>
        </section>
      )}
      {res && res.articles.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">
            {res.articles.length}
            {res.articles.length >= 30 ? "+" : ""}{" "}
            {res.articles.length === 1 ? "artículo" : "artículos"}
          </h3>
          <ul className="space-y-2">
            {res.articles.map((a) => (
              <li
                key={`${a.normKey}-${a.number}`}
                className="rounded-lg border border-ink-200 p-3"
                data-testid="resultado-articulo"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-ink-900">
                      Artículo {a.number}{" "}
                      <span className="font-normal text-ink-600">
                        · {a.lawName}
                      </span>
                    </p>
                    {a.heading && (
                      <p className="text-xs text-ink-500">{a.heading}</p>
                    )}
                  </div>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() =>
                        push({
                          kind: "range",
                          normKey: a.normKey,
                          name: a.lawName,
                          from: Math.max(1, a.ordinal - 3),
                          to: a.ordinal + 3,
                          title: `Art. ${a.number} y alrededor`,
                          focus: a.number,
                        })
                      }
                    >
                      Leer
                    </button>
                    <TrayAddButton normKey={a.normKey} article={a.number} />
                  </span>
                </div>
                {a.body ? (
                  <ArticleText body={a.body} />
                ) : (
                  a.snippet && (
                    <p className="mt-1 text-sm text-ink-700">
                      {highlight(a.snippet)}
                    </p>
                  )
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LawView({
  view,
  push,
}: {
  view: Extract<View, { kind: "law" }>;
  push: (v: View) => void;
}) {
  const [outline, setOutline] = useState<Awaited<
    ReturnType<typeof explorerOutlineAction>
  > | null>(null);
  useEffect(() => {
    let live = true;
    explorerOutlineAction(view.normKey).then((o) => live && setOutline(o));
    return () => {
      live = false;
    };
  }, [view.normKey]);
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <SearchBox
        label={`Buscar en ${view.name}`}
        placeholder="Número de artículo (29, 28 y 29) o palabras"
        onSearch={(q) =>
          push({ kind: "search", q, normKey: view.normKey, lawName: view.name })
        }
      />
      {!outline && <p className="text-sm text-ink-500">Cargando el índice…</p>}
      {outline && (
        <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
          {outline.map((g) => (
            <li key={g.from}>
              <button
                type="button"
                className="flex w-full flex-wrap items-baseline justify-between gap-2 px-3 py-2.5 text-left hover:bg-ink-50"
                onClick={() =>
                  push({
                    kind: "range",
                    normKey: view.normKey,
                    name: view.name,
                    from: g.from,
                    to: g.to,
                    title:
                      g.heading.split(" · ").at(-1)?.split(":")[0] ?? g.heading,
                  })
                }
              >
                <span className="text-sm text-ink-800">{g.heading}</span>
                <span className="whitespace-nowrap text-xs text-ink-500">
                  {g.first === g.last
                    ? `Art. ${g.first}`
                    : `Arts. ${g.first} a ${g.last}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RangeView({ view }: { view: Extract<View, { kind: "range" }> }) {
  const [arts, setArts] = useState<ExplorerArticle[] | null>(null);
  const { tray, run, pending } = useTray();
  useEffect(() => {
    let live = true;
    explorerArticlesAction(view.normKey, view.from, view.to).then(
      (a) => live && setArts(a),
    );
    return () => {
      live = false;
    };
  }, [view.normKey, view.from, view.to]);
  useEffect(() => {
    if (arts && view.focus)
      document
        .getElementById(`exp-art-${view.focus.replace(/\s+/g, "-")}`)
        ?.scrollIntoView({ block: "start" });
  }, [arts, view.focus]);
  const missing = (arts ?? []).filter(
    (a) => !tray.some((t) => t.normKey === a.normKey && t.article === a.number),
  );
  return (
    <div className="p-4 sm:p-5">
      {!arts && <p className="text-sm text-ink-500">Cargando los artículos…</p>}
      {arts && arts.length > 1 && (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={pending || missing.length === 0}
            onClick={() =>
              run(() =>
                addArticlesToTrayAction(
                  view.normKey,
                  missing.map((a) => a.number),
                ),
              )
            }
          >
            {missing.length === 0
              ? "Todos agregados"
              : `Agregar los ${arts.length} artículos`}
          </button>
        </div>
      )}
      <div className="space-y-3">
        {arts?.map((a, i) => (
          <div key={a.number}>
            {a.heading && a.heading !== arts[i - 1]?.heading && (
              <p className="mb-2 rounded bg-ink-50 px-3 py-1.5 text-xs font-medium text-ink-600">
                {a.heading}
              </p>
            )}
            <article
              id={`exp-art-${a.number.replace(/\s+/g, "-")}`}
              className={`scroll-mt-4 rounded-lg border p-3 ${view.focus === a.number ? "border-brand-300 ring-1 ring-brand-200" : "border-ink-200"}`}
            >
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif font-semibold text-ink-900">
                  Artículo {a.number}
                </h3>
                <TrayAddButton normKey={a.normKey} article={a.number} />
              </div>
              <ArticleText body={a.body ?? ""} />
            </article>
          </div>
        ))}
      </div>
    </div>
  );
}

function ArticleText({ body }: { body: string }) {
  const paras = body
    .split(/\n{2,}|\n(?=\()/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className="mt-1 space-y-1.5 text-sm leading-relaxed text-ink-800">
      {paras.map((p, i) =>
        /^\((Así|Esta ley|El nombre|Derogado|\*)/i.test(p) ? (
          <p key={i} className="text-xs text-ink-500">
            {p}
          </p>
        ) : (
          <p key={i} className="whitespace-pre-line">
            {p}
          </p>
        ),
      )}
    </div>
  );
}

function highlight(snippet: string) {
  return snippet.split(/(\[\[.*?\]\])/g).map((p, i) =>
    p.startsWith("[[") && p.endsWith("]]") ? (
      <mark key={i} className="rounded bg-amber-100 px-0.5 text-ink-900">
        {p.slice(2, -2)}
      </mark>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

/* ─────────────── Bandeja ─────────────── */

function TrayFooter({
  showTray,
  setShowTray,
}: {
  showTray: boolean;
  setShowTray: (v: boolean) => void;
}) {
  const { tray } = useTray();
  if (showTray) return null;
  return (
    <footer
      className="flex items-center justify-between gap-3 border-t border-ink-200 bg-ink-50 px-4 py-3 sm:px-5"
      data-testid="bandeja-barra"
    >
      <p className="text-sm text-ink-800">
        <span className="font-semibold">Bandeja:</span>{" "}
        {tray.length ? traySummary(tray) : "vacía"}
      </p>
      <button
        type="button"
        className="btn-primary btn-sm"
        disabled={tray.length === 0}
        onClick={() => setShowTray(true)}
      >
        Ver bandeja y terminar
      </button>
    </footer>
  );
}

function itemLabel(i: TrayItem) {
  if (!i.article) return "La norma completa";
  return /^[\d]/.test(i.article) && !/[,y]|al/.test(i.article)
    ? `Artículo ${i.article}`
    : `Artículos ${i.article}`;
}

function TrayPanel({
  context,
  onDone,
  onBack,
}: {
  context: ExplorerContext;
  onDone: () => void;
  onBack: () => void;
}) {
  const { tray, run, pending, message, setMessage } = useTray();
  const groups = useMemo(() => groupTray(tray), [tray]);
  const [withText, setWithText] = useState(false);
  const [matters, setMatters] = useState<
    { id: number; label: string }[] | null
  >(null);
  const [matterId, setMatterId] = useState("");
  const [busy, startBusy] = useTransition();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (context.kind !== "free") return;
    let live = true;
    trayMattersAction().then((m) => live && setMatters(m));
    return () => {
      live = false;
    };
  }, [context.kind]);

  const copy = (text: boolean) =>
    startBusy(async () => {
      const t = text ? await trayTextAction(true) : trayBasisText(tray);
      try {
        await navigator.clipboard.writeText(t);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        /* sin permiso para el portapapeles */
      }
    });

  if (tray.length === 0)
    return (
      <div className="space-y-3 p-5">
        {message?.ok ? (
          <p
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          >
            {message.ok}
          </p>
        ) : (
          <p className="text-sm text-ink-600">
            La bandeja está vacía. Busca o recorre una ley y pulsa «+ Agregar»
            en los artículos que quieras citar.
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={onBack}>
            ← Seguir buscando
          </button>
          {message?.ok && (
            <button type="button" className="btn-primary" onClick={onDone}>
              Cerrar
            </button>
          )}
        </div>
      </div>
    );

  return (
    <div className="space-y-4 p-4 sm:p-5" data-testid="bandeja">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold">
          Bandeja · {traySummary(tray)}
        </h3>
        <button type="button" className="btn-secondary btn-sm" onClick={onBack}>
          ← Seguir buscando
        </button>
      </div>
      {groups.map((g) => (
        <section key={g.key} className="rounded-lg border border-ink-200">
          <h4 className="border-b border-ink-100 bg-ink-50 px-3 py-2 text-sm font-semibold text-ink-800">
            {g.label}
          </h4>
          <ul className="divide-y divide-ink-100">
            {g.items.map((i) => {
              const pos = tray.findIndex((t) => t.id === i.id);
              return (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center gap-2 px-3 py-2"
                  data-testid="bandeja-item"
                >
                  <span className="min-w-28 text-sm text-ink-900">
                    {itemLabel(i)}
                  </span>
                  <input
                    className="input h-8 min-w-0 flex-1 py-1 text-sm"
                    defaultValue={i.note ?? ""}
                    placeholder="Nota: para qué se cita (opcional)"
                    aria-label={`Nota para ${itemLabel(i)} de ${g.label}`}
                    maxLength={1000}
                    onBlur={(e) =>
                      e.target.value.trim() !== (i.note ?? "") &&
                      run(() => setTrayNoteAction(i.id, e.target.value))
                    }
                  />
                  <span className="flex gap-0.5">
                    <button
                      type="button"
                      className="btn-ghost btn-sm px-2"
                      disabled={pending || pos === 0}
                      onClick={() => run(() => moveTrayItemAction(i.id, "up"))}
                      aria-label={`Subir ${itemLabel(i)}`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm px-2"
                      disabled={pending || pos === tray.length - 1}
                      onClick={() =>
                        run(() => moveTrayItemAction(i.id, "down"))
                      }
                      aria-label={`Bajar ${itemLabel(i)}`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm px-2 text-red-700"
                      disabled={pending}
                      onClick={() => run(() => removeFromTrayAction(i.id))}
                      aria-label={`Quitar ${itemLabel(i)} de ${g.label}`}
                    >
                      ✕
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="rounded-lg border border-ink-200 bg-ink-50 p-3">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-500">
          Así quedará la cita
        </p>
        <pre className="whitespace-pre-wrap font-sans text-sm text-ink-800">
          {trayBasisText(tray)}
        </pre>
      </section>

      {message?.error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {message.error}
        </p>
      )}

      <div className="space-y-3 border-t border-ink-100 pt-4">
        {context.kind === "matter" && (
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            disabled={pending}
            onClick={() => run(() => citeTrayInMatterAction(context.matterId))}
            data-testid="citar-bandeja"
          >
            Citar en el expediente
          </button>
        )}
        {context.kind === "writing" && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              data-testid="insertar-bandeja"
              onClick={() =>
                startBusy(async () => {
                  context.onInsert(await trayTextAction(withText));
                  setTray((await clearTrayAction()).tray);
                  setMessage(null);
                  onDone();
                })
              }
            >
              {busy ? "Insertando…" : "Insertar en el escrito"}
            </button>
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                checked={withText}
                onChange={(e) => setWithText(e.target.checked)}
              />{" "}
              Con el texto de cada artículo
            </label>
          </div>
        )}
        {context.kind === "free" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="block min-w-0 flex-1">
              <span className="label">Citar en el expediente</span>
              <select
                className="input"
                value={matterId}
                onChange={(e) => setMatterId(e.target.value)}
                aria-label="Expediente donde citar"
              >
                <option value="">
                  {matters ? "Elige un expediente…" : "Cargando…"}
                </option>
                {matters?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-primary"
              disabled={pending || !matterId}
              onClick={() =>
                run(() => citeTrayInMatterAction(Number(matterId)))
              }
              data-testid="citar-bandeja"
            >
              Citar
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={busy}
            onClick={() => copy(false)}
          >
            Copiar las citas
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={busy}
            onClick={() => copy(true)}
          >
            Copiar con el texto
          </button>
          <span
            aria-live="polite"
            className="self-center text-xs text-emerald-700"
          >
            {copied ? "Copiado" : ""}
          </span>
          <button
            type="button"
            className="btn-ghost btn-sm ml-auto text-red-700"
            disabled={pending}
            onClick={() => {
              if (confirm("¿Vaciar la bandeja?")) run(() => clearTrayAction());
            }}
          >
            Vaciar
          </button>
        </div>
      </div>
    </div>
  );
}
