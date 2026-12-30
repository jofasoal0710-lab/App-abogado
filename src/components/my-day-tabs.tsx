"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const TABS = [
  { href: "/hoy", label: "Hoy" },
  { href: "/semana", label: "Mi semana" },
  { href: "/pendientes", label: "Pendientes" },
  { href: "/tareas", label: "Tareas" },
  { href: "/horas", label: "Horas" },
] as const;

/**
 * «Mi día»: Hoy, Mi semana, Pendientes, Tareas y Horas son vistas de lo mismo (lo tuyo). En el menú son una sola entrada y,
 * dentro, se cambia de vista con estas pestañas. Solo aparecen en esas pantallas.
 */
export function MyDayTabs({ openTasks, tasksOverdue }: { openTasks: number; tasksOverdue: boolean }) {
  const pathname = usePathname();
  const current = TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`));
  const navRef = useRef<HTMLElement>(null);
  // En el teléfono la fila se desplaza de lado: deja a la vista la pestaña actual (antes «Horas» salía cortada).
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) nav.scrollLeft = Math.max(0, active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2);
  }, [pathname]);
  if (!current) return null;
  return (
    <nav ref={navRef} aria-label="Mi día" className="no-print mb-4 flex gap-1 overflow-x-auto rounded-xl border border-ink-200 bg-surface p-1" data-testid="mi-dia-tabs">
      {TABS.map((t) => {
        const active = t.href === current.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${active ? "bg-brand-700 text-white" : "text-ink-700 hover:bg-ink-100"}`}
          >
            {t.label}
            {t.href === "/tareas" && openTasks > 0 && (
              <span className={`rounded-full px-1.5 text-xs ${tasksOverdue ? "bg-red-600 text-white" : active ? "bg-white/25 text-white" : "bg-ink-100 text-ink-700"}`} aria-label={`${openTasks} abiertas`}>
                {openTasks}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
