"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import { MoreMenu } from "./more-menu";

/** Las entradas del menú «+ Nuevo»; si se está dentro de un expediente, quedan ligadas a él. */
export function quickAddItems(pathname: string): { href: string; label: string; testid: string }[] {
  const m = /^\/expedientes\/(\d+)(?:\/|$)/.exec(pathname);
  const id = m?.[1];
  if (!id) {
    return [
      { href: "/agenda/nuevo", label: "Plazo o evento", testid: "nuevo-plazo" },
      { href: "/agenda/nuevo?tipo=tarea", label: "Tarea", testid: "nuevo-tarea" },
      { href: "/agenda/nuevo?tipo=audiencia", label: "Audiencia", testid: "nuevo-audiencia" },
      { href: "/horas", label: "Registro de horas", testid: "nuevo-horas" },
      { href: "/expedientes/nuevo", label: "Expediente", testid: "nuevo-expediente" },
    ];
  }
  const back = encodeURIComponent(`/expedientes/${id}?tab=agenda`);
  return [
    { href: `/expedientes/${id}/notificacion`, label: "Llegó una notificación", testid: "nuevo-notificacion" },
    { href: `/agenda/nuevo?expediente=${id}&returnTo=${back}`, label: "Plazo o evento", testid: "nuevo-plazo" },
    { href: `/agenda/nuevo?expediente=${id}&tipo=tarea&returnTo=${back}`, label: "Tarea", testid: "nuevo-tarea" },
    { href: `/expedientes/${id}?tab=notas`, label: "Nota", testid: "nuevo-nota" },
    { href: `/expedientes/${id}?tab=horas`, label: "Registro de horas", testid: "nuevo-horas" },
  ];
}

/** Botón «+ Nuevo»: crear lo más común desde cualquier pantalla. */
export function QuickAdd({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname() ?? "/";
  const items = quickAddItems(pathname);
  const inMatter = items[0].testid === "nuevo-notificacion";
  return (
    <MoreMenu
      label="Crear nuevo"
      align={compact ? "right" : "left"}
      trigger={
        compact ? (
          <Icon name="mas" className="h-5 w-5" />
        ) : (
          <span className="flex items-center gap-2">
            <Icon name="mas" className="h-4 w-4" /> Nuevo
          </span>
        )
      }
      triggerClassName={compact ? "btn-ghost" : "flex w-full items-center gap-2 rounded-lg bg-side-hover px-3 py-2 text-sm font-medium text-side-fg ring-1 ring-inset ring-current/15"}
    >
      {inMatter && <p className="px-3 pb-1 pt-2 text-xs text-ink-500">En este expediente</p>}
      {items.map((it) => (
        <Link key={it.testid} href={it.href} className="block px-3 py-2 text-sm text-ink-800 hover:bg-ink-50" data-testid={it.testid}>
          {it.label}
        </Link>
      ))}
    </MoreMenu>
  );
}
