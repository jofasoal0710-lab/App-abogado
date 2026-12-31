"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { logoutAction } from "@/app/login/actions";
import { clearOfflineSheets } from "@/lib/offline-sheets";
import { toggleDarkAction, toggleDensityAction } from "@/app/(app)/cuenta/theme-actions";
import { openCommandPalette, SearchButton } from "./command-palette";
import { Icon, type IconName } from "./icons";
import { QuickAdd } from "./quick-add";
import { cleanRecent, RECENT_KEY, type RecentMatter } from "@/lib/recent-matters";

export type NavItem = { href: string; label: string; icon: IconName; /** Otras rutas que cuentan como esta sección. */ also?: string[]; /** Contador (p. ej. tareas abiertas); rojo si `alert`. */ badge?: number; alert?: boolean; /** Qué cuenta el contador, para lectores de pantalla («abiertas», «pendientes»). */ badgeLabel?: string };
export type NavGroup = { title: string | null; items: NavItem[] };

const STORAGE_KEY = "menu-plegado";

function isActive(pathname: string, item: NavItem) {
  return item.href === "/" ? pathname === "/" : [item.href, ...(item.also ?? [])].some((h) => pathname.startsWith(h));
}

/**
 * Menú principal: secciones plegables (se recuerda lo plegado en este navegador; la sección de la
 * página actual siempre está abierta), búsqueda (Ctrl+K) y, en el móvil, un panel que se abre con ☰.
 */
export function Sidebar({
  groups,
  firmName,
  firmShortName,
  user,
  darkMode,
}: {
  groups: NavGroup[];
  firmName: string;
  firmShortName?: string;
  user: { name: string; roleName: string; initials: string };
  darkMode: boolean;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<RecentMatter[]>([]);
  useEffect(() => {
    const read = () => {
      try {
        setRecent(cleanRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")));
      } catch {
        setRecent([]);
      }
    };
    read();
    window.addEventListener("recientes", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("recientes", read);
      window.removeEventListener("storage", read);
    };
  }, []);

  useEffect(() => {
    try {
      // Sincroniza con el almacenamiento del navegador tras hidratar (en el servidor no existe).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")));
    } catch {
      /* sin almacenamiento: todo abierto */
    }
  }, []);
  // Al cambiar de página se cierra (ajuste durante el renderizado, sin efecto: patrón recomendado por React).
  const [shownFor, setShownFor] = useState(pathname);
  if (pathname !== shownFor) {
    setShownFor(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const toggle = (title: string) => {
    const next = new Set(collapsed);
    if (next.has(title)) next.delete(title);
    else next.add(title);
    setCollapsed(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      /* no pasa nada */
    }
  };

  const modeLabel = darkMode ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  const recentBlock =
    recent.length > 0 ? (
          <div className="pt-2" data-testid="recientes">
            <p className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-side-muted">Recientes</p>
            <ul className="space-y-0.5">
              {recent.map((m) => {
                const here = pathname === `/expedientes/${m.id}` || pathname.startsWith(`/expedientes/${m.id}/`);
                return (
                  <li key={m.id}>
                    <Link href={`/expedientes/${m.id}`} aria-current={here ? "page" : undefined} title={m.title} className={`flex flex-col rounded-lg px-3 py-1.5 text-sm transition-colors ${here ? "bg-side-hover text-side-fg" : "text-side-muted hover:bg-side-hover hover:text-side-fg"}`}>
                      <span className="truncate font-medium">{m.title}</span>
                      <span className="truncate text-xs">{m.number}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
    ) : null;
  const iconBtn = "rounded-md p-1.5 text-side-muted hover:bg-side-hover hover:text-side-fg focus-visible:outline-2 focus-visible:outline-side-fg";

  const panel = (
    <>
      <Link href="/" className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-1 text-side-fg focus-visible:outline-2 focus-visible:outline-side-fg">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white ring-2 ring-white/20">
          <Icon name="balanza" className="h-5 w-5" />
        </span>
        <span className="font-serif text-base font-semibold leading-tight">{firmName}</span>
      </Link>
      <div className="mx-3 mb-3" data-tour="buscar">
        <SearchButton className="flex w-full items-center gap-2 rounded-lg bg-side-hover px-3 py-2 text-sm text-side-fg ring-1 ring-inset ring-current/15 hover:text-side-fg" />
      </div>
      <div className="mx-3 mb-3" data-testid="nuevo-lateral">
        <QuickAdd />
      </div>
      <nav
        aria-label="Principal"
        data-tour="menu"
        className="side-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-3"
        onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
      >
        {groups.map((g, gi) => {
          const containsActive = g.items.some((it) => isActive(pathname, it));
          const isCollapsed = !!g.title && collapsed.has(g.title) && !containsActive;
          const listId = `menu-${gi}`;
          return (
            <Fragment key={g.title ?? gi}>
            <div className={g.title ? "pt-2" : ""}>
              {g.title && (
                <button
                  type="button"
                  onClick={() => toggle(g.title!)}
                  aria-expanded={!isCollapsed}
                  aria-controls={listId}
                  className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-side-muted hover:text-side-fg"
                >
                  {g.title}
                  <Icon name="flecha" className={`h-3.5 w-3.5 transition-transform ${isCollapsed ? "" : "rotate-90"}`} />
                </button>
              )}
              {!isCollapsed && (
                <ul id={listId} className="space-y-0.5">
                  {g.items.map((item) => {
                    const active = isActive(pathname, item);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-side-fg ${
                            active ? "bg-side-active text-side-active-fg shadow-sm" : "text-side-muted hover:bg-side-hover hover:text-side-fg"
                          }`}
                        >
                          <Icon name={item.icon} className={`h-5 w-5 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none ${active ? "text-side-active-fg" : "text-side-muted"}`} />
                          {item.label}
                          {item.badge ? (
                            <span className={`ml-auto min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums ${item.alert ? "bg-red-500 text-white" : "bg-white/20 text-current"}`} aria-label={`${item.badge} ${item.badgeLabel ?? "abiertas"}${item.alert ? ", alguna vencida" : ""}`}>
                              {item.badge}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {gi === 1 && recentBlock}
            </Fragment>
          );
        })}
      </nav>
      <div className="mx-3 flex items-center gap-2 rounded-lg bg-side-2 px-3 py-3" data-tour="cuenta">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white" aria-hidden="true">
          {user.initials}
        </span>
        <div className="min-w-0 flex-1">
          <Link href="/cuenta" className="block truncate text-sm font-medium text-side-fg hover:underline">
            {user.name}
          </Link>
          <p className="truncate text-xs text-side-muted">{user.roleName}</p>
        </div>
        <form action={toggleDensityAction} className="hidden lg:block">
          <button className={iconBtn} title="Vista compacta o cómoda" data-testid="densidad">
            <Icon name="densidad" className="h-5 w-5" />
            <span className="sr-only">Vista compacta o cómoda</span>
          </button>
        </form>
        <form action={toggleDarkAction}>
          <button className={iconBtn} title={modeLabel}>
            <Icon name={darkMode ? "sol" : "luna"} className="h-5 w-5" />
            <span className="sr-only">{modeLabel}</span>
          </button>
        </form>
        <form action={logoutAction} onSubmit={() => void clearOfflineSheets()}>
          <button className={iconBtn} title="Cerrar sesión">
            <Icon name="salir" className="h-5 w-5" />
            <span className="sr-only">Cerrar sesión</span>
          </button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* Escritorio: barra lateral fija */}
      <aside className="side-panel no-print hidden shrink-0 flex-col border-ink-200 bg-side pb-4 pt-6 [[data-sidebar=clara]_&]:border-r lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64">{panel}</aside>

      {/* Móvil: barra superior con ☰, búsqueda y modo */}
      <div className="no-print sticky top-0 z-30 flex items-center gap-1 border-b border-ink-200/60 top-glass px-2 py-1.5 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost" aria-label="Abrir el menú" aria-expanded={open}>
          <Icon name="menu" className="h-6 w-6" />
        </button>
        <Link href="/" className="tap min-w-0 flex-1 truncate font-serif text-base font-semibold text-ink-900" title={firmName} aria-label={`${firmName}: ir al panel`}>
          {firmShortName ?? firmName}
        </Link>
        <span data-testid="nuevo-movil">
          <QuickAdd compact />
        </span>
        <button type="button" onClick={openCommandPalette} className="btn-ghost" aria-label="Buscar" data-tour="buscar">
          <Icon name="buscar" className="h-5 w-5" />
        </button>
        <form action={toggleDarkAction}>
          <button className="btn-ghost" aria-label={modeLabel}>
            <Icon name={darkMode ? "sol" : "luna"} className="h-5 w-5" />
          </button>
        </form>
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button type="button" className="fade-enter absolute inset-0 bg-ink-900/50" aria-label="Cerrar el menú" onClick={() => setOpen(false)} />
          <aside className="drawer-left-enter relative flex h-full w-[min(18rem,85vw)] flex-col bg-side pb-4 pt-4 shadow-2xl">
            <button type="button" onClick={() => setOpen(false)} className={`absolute right-2 top-2 ${iconBtn}`} aria-label="Cerrar el menú">
              <Icon name="cerrar" className="h-5 w-5" />
            </button>
            {panel}
          </aside>
        </div>
      )}
    </>
  );
}
