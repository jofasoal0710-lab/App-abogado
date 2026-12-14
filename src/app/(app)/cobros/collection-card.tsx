"use client";

import { copyText } from "@/lib/clipboard";
import { useState } from "react";
import type { CollectionTone } from "@/lib/collections";

const TONES: { key: CollectionTone; label: string }[] = [
  { key: "amable", label: "Amable" },
  { key: "firme", label: "Firme" },
  { key: "ultimo", label: "Último aviso" },
];

/** Mensaje de cobro con selector de tono, editable, para copiar, WhatsApp o correo. */
export function CollectionMessage({
  messages,
  suggested,
  phoneDigits,
  email,
  subject,
}: {
  messages: Record<CollectionTone, string>;
  suggested: CollectionTone;
  phoneDigits: string | null;
  email: string | null;
  subject: string;
}) {
  const [tone, setTone] = useState<CollectionTone>(suggested);
  const [text, setText] = useState(messages[suggested]);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const wa = `${phoneDigits ? `https://wa.me/${phoneDigits}` : "https://wa.me/"}?text=${encodeURIComponent(text)}`;
  const mail = `mailto:${email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Tono del mensaje" className="flex flex-wrap gap-2">
        {TONES.map((t) => (
          <button
            key={t.key}
            type="button"
            role="radio"
            aria-checked={tone === t.key}
            className={tone === t.key ? "btn-primary btn-sm" : "btn-secondary btn-sm"}
            onClick={() => {
              setTone(t.key);
              setText(messages[t.key]);
            }}
          >
            {t.label}
            {t.key === suggested && <span className="sr-only"> (sugerido)</span>}
          </button>
        ))}
      </div>
      <textarea aria-label="Mensaje de cobro" rows={9} className="input text-sm" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
          Enviar por WhatsApp
        </a>
        <a href={mail} className="btn-secondary btn-sm">
          Enviar por correo
        </a>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={async () => {
            const ok = await copyText(text);
            setCopied(ok);
            setCopyFailed(!ok);
            setTimeout(() => { setCopied(false); setCopyFailed(false); }, 2500);
          }}
        >
          {copied ? "✓ Copiado" : copyFailed ? "No se pudo copiar" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
