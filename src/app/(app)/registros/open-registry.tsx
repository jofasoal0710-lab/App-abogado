"use client";

import { copyText } from "@/lib/clipboard";
import { useState } from "react";

/**
 * Abre la consulta oficial en otra pestaña y deja copiada la referencia (cédula, finca, placa…) para
 * pegarla allí. Los registros no permiten rellenarla desde fuera.
 */
export function OpenRegistry({ url, label, reference }: { url: string; label: string; reference: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={async () => {
        if (!reference) return;
        const ok = await copyText(reference);
        setCopied(ok);
        setTimeout(() => setCopied(false), 4000);
      }}
      className="btn-secondary btn-sm"
    >
      {copied ? `Copiado ${reference}: pégalo allí` : label}
    </a>
  );
}
