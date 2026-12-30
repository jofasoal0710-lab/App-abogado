"use client";

import { useEffect, useRef } from "react";

/**
 * Pantalla de solo lectura: los formularios que cambian algo se apagan (inert: no se pueden tocar ni alcanzar con el teclado)
 * y se ven atenuados. La protección real está en el servidor (cada acción vuelve a comprobarlo); esto evita el intento.
 * Los formularios marcados con data-keep (el pedido de acceso) siguen activos.
 */
export function ReadOnlyGuard({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const apply = () => {
      el.querySelectorAll("form").forEach((f) => {
        if (f.closest("[data-keep]") || f.hasAttribute("data-keep")) return;
        // Los buscadores y filtros (método GET) no cambian nada: se dejan.
        if ((f.getAttribute("method") ?? "").toLowerCase() === "get") return;
        if (!f.hasAttribute("inert")) {
          f.setAttribute("inert", "");
          f.setAttribute("data-solo-lectura-form", "");
        }
      });
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return (
    <div ref={root} data-solo-lectura="1">
      {children}
    </div>
  );
}
