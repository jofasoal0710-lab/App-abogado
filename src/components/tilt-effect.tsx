"use client";

import { useEffect } from "react";

/**
 * Inclinación suave (máximo 3°) de las tarjetas marcadas con `data-tilt`, que sigue al puntero y vuelve a su sitio al
 * salir. Un solo escuchador para toda la página: las tarjetas solo llevan el atributo. Solo con ratón o lápiz (no en
 * el teléfono) y nunca si se pidió menos movimiento. Al terminar deja el transform vacío, para no crear capas sobrantes.
 */
const MAX_DEG = 3;
export function TiltEffect() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let current: HTMLElement | null = null;
    const reset = (el: HTMLElement | null) => {
      if (!el) return;
      el.style.transform = "";
      el.removeAttribute("data-tilting");
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const target = (e.target as Element | null)?.closest?.("[data-tilt]") as HTMLElement | null;
      if (target !== current) { reset(current); current = target; }
      if (!target) return;
      const r = target.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) return;
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      // Las tarjetas muy grandes se inclinan menos, para que no «bailen».
      const k = Math.min(1, 520 / Math.max(r.width, r.height));
      target.setAttribute("data-tilting", "1");
      target.style.transform = `perspective(900px) rotateX(${(-py * 2 * MAX_DEG * k).toFixed(2)}deg) rotateY(${(px * 2 * MAX_DEG * k).toFixed(2)}deg) translateY(-2px)`;
    };
    const onLeave = () => { reset(current); current = null; };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      reset(current);
    };
  }, []);
  return null;
}
