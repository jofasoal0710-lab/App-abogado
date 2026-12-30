"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const noopSubscribe = () => () => {};

/**
 * Menú «⋯» para las acciones poco frecuentes o destructivas (borrar, descargar .ics…), para que no queden
 * al lado de las de uso diario y no se toquen por error. Es un <details> nativo: funciona sin JavaScript y con
 * teclado; con JavaScript además se cierra al hacer clic fuera, al pulsar Escape o al elegir un enlace, y se
 * coloca en posición fija junto al botón (así no lo recortan las tablas con desplazamiento) y hacia arriba si
 * abajo no cabe.
 */
export function MoreMenu({
  label = "Más acciones",
  children,
  align = "right",
  trigger,
  triggerClassName,
}: {
  label?: string;
  children: React.ReactNode;
  align?: "left" | "right";
  /** Contenido del botón que abre el menú (por defecto «⋯»). */
  trigger?: React.ReactNode;
  triggerClassName?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties | undefined>(undefined);
  // Con JavaScript el panel se pinta en <body>: dentro de una tabla con desplazamiento o de una celda pegajosa se recortaba o quedaba lejos del botón.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const place = () => {
      setOpen(d.open);
      if (!d.open) return setPos(undefined);
      const r = d.querySelector("summary")!.getBoundingClientRect();
      const h = panel.current?.offsetHeight ?? 0;
      const below = window.innerHeight - r.bottom;
      const up = below < h + 12 && r.top > below;
      const horiz = align === "right" ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, r.left) };
      setPos({ position: "fixed", ...horiz, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    };
    const close = () => {
      if (d.open) d.open = false;
    };
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (d.open && !d.contains(t) && !panel.current?.contains(t)) d.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && d.open) {
        d.open = false;
        d.querySelector("summary")?.focus();
      }
    };
    d.addEventListener("toggle", place);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    // En posición fija, el menú no seguiría al botón al desplazar: se cierra.
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      d.removeEventListener("toggle", place);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [align]);

  // Al abrirse el panel ya existe y se puede medir: se vuelve a colocar con su altura real.
  useLayoutEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    const r = d.querySelector("summary")!.getBoundingClientRect();
    const h = panel.current?.offsetHeight ?? 0;
    const below = window.innerHeight - r.bottom;
    const up = below < h + 12 && r.top > below;
    const horiz = align === "right" ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, r.left) };
    setPos({ position: "fixed", ...horiz, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  }, [open, align]);

  const panelEl = (
    <div
      ref={panel}
      style={pos}
      className={`pop-enter absolute z-40 mt-1 min-w-48 rounded-lg border border-ink-200 bg-surface p-1 text-left shadow-lg ${align === "right" ? "right-0" : "left-0"} [&_a]:flex [&_a]:w-full [&_a]:justify-start [&_button]:flex [&_button]:w-full [&_button]:justify-start max-sm:[&_a]:min-h-11 max-sm:[&_button]:min-h-11`}
      onClick={(e) => {
        // Un enlace cierra el menú al momento; un botón de confirmar lo cierra tras su propio diálogo.
        if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false;
      }}
    >
      {children}
    </div>
  );

  return (
    <details ref={ref} className="no-print relative">
      <summary
        aria-label={label}
        title={label}
        className={`${triggerClassName ?? "btn-ghost btn-sm h-9 min-w-9 px-2 text-lg leading-none text-ink-600"} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        {trigger ?? <span aria-hidden="true">⋯</span>}
      </summary>
      {mounted ? (open ? createPortal(panelEl, document.body) : null) : panelEl}
    </details>
  );
}
