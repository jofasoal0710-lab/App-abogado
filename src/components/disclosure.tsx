"use client";

import { useState } from "react";

/**
 * Sección plegable que recuerda si está abierta: no se pliega sola cuando la página se vuelve a pintar
 * (por ejemplo, tras enviar el formulario que lleva dentro, que así sigue mostrando su mensaje).
 */
export function Disclosure({ summary, defaultOpen = false, className, summaryClassName, children }: { summary: React.ReactNode; defaultOpen?: boolean; className?: string; summaryClassName?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details className={className} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={summaryClassName}>{summary}</summary>
      {children}
    </details>
  );
}
