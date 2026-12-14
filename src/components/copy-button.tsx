"use client";

import { useState } from "react";
import { copyText } from "@/lib/clipboard";

/** Copia un texto al portapapeles (para pegarlo en plataformas externas sin conexión directa, como INDEX). */
export function CopyButton({ text, label = "Copiar", className = "btn-ghost btn-sm" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const ok = await copyText(text);
        setDone(ok);
        setFailed(!ok);
        setTimeout(() => { setDone(false); setFailed(false); }, 2500);
      }}
    >
      <span aria-live="polite">{done ? "Copiado" : failed ? "No se pudo copiar" : label}</span>
    </button>
  );
}
