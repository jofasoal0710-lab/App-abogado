"use client";

import { useState } from "react";
import { CopyButton } from "@/components/copy-button";

export function MessageEditor({ initial, phone, email, subject, whatsappBase }: { initial: string; phone: string | null; email: string | null; subject: string; whatsappBase: string }) {
  const [text, setText] = useState(initial);
  return (
    <div className="card card-pad max-w-2xl">
      <label className="label" htmlFor="mensaje-cliente">Mensaje</label>
      <textarea id="mensaje-cliente" className="input min-h-72 font-sans" value={text} onChange={(e) => setText(e.target.value)} data-testid="mensaje-texto" />
      <div className="mt-4 flex flex-wrap gap-2">
        <CopyButton text={text} label="Copiar mensaje" className="btn-primary" />
        <a className="btn-secondary" href={`${whatsappBase}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" data-testid="mensaje-whatsapp">
          Abrir en WhatsApp{phone ? "" : " (sin teléfono)"}
        </a>
        {email && (
          <a className="btn-secondary" href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`} data-testid="mensaje-correo">
            Abrir en el correo
          </a>
        )}
        <button type="button" className="btn-ghost" onClick={() => setText(initial)}>Restablecer</button>
      </div>
    </div>
  );
}
