"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { copyText } from "@/lib/clipboard";
import { stars } from "@/lib/feedback-core";
import type { MatterFeedbackView } from "@/lib/feedback";
import { requestFeedbackAction } from "./actions";

/** «Opinión del cliente» en un expediente cerrado: pedirla, ver el enlace pendiente o leer lo que contestó. */
export function FeedbackCard({ matterId, view, canRequest }: { matterId: number; view: MatterFeedbackView; canRequest: boolean }) {
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const ask = (
    <button type="button" className="btn-primary btn-sm" disabled={pending} data-testid="pedir-opinion" onClick={() => start(async () => setMsg(await requestFeedbackAction(matterId)))}>
      {pending ? "Creando…" : view.state === "caducada" ? "Pedir de nuevo" : "Pedir su opinión"}
    </button>
  );
  return (
    <section className="card card-pad mb-4" aria-labelledby="h-opinion" data-testid="opinion-cliente">
      <h2 id="h-opinion" className="font-serif text-lg font-semibold">
        Opinión del cliente
      </h2>
      {view.state === "contestada" && (
        <div className="mt-2" data-testid="opinion-respuesta">
          <p className="text-xl text-amber-600" aria-label={`${view.rating} de 5 estrellas`}>
            {stars(view.rating ?? 0)} <span className="text-sm text-ink-700">{view.rating} de 5</span>
          </p>
          {view.comment ? <p className="mt-1 whitespace-pre-wrap text-sm text-ink-800">«{view.comment}»</p> : <p className="mt-1 text-sm text-ink-600">No dejó comentario.</p>}
          {view.answeredAt && <p className="mt-1 text-xs text-ink-600">Contestó el {new Date(view.answeredAt).toLocaleDateString("es-CR", { dateStyle: "long" })}.</p>}
        </div>
      )}
      {view.state === "pendiente" && view.message && (
        <div className="mt-2 space-y-2" data-testid="opinion-pendiente">
          <p className="text-sm text-ink-600">Esperando la respuesta. El enlace vale hasta el {new Date(view.expiresAt ?? "").toLocaleDateString("es-CR", { dateStyle: "long" })} y solo se puede contestar una vez.</p>
          <textarea className="input text-sm" rows={5} readOnly value={view.message} aria-label="Mensaje para el cliente" data-testid="opinion-mensaje" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1.5" onClick={async () => setCopied(await copyText(view.message ?? ""))} data-testid="opinion-copiar">
              <Icon name="copiar" className="h-4 w-4" /> {copied ? "✓ Copiado" : "Copiar mensaje"}
            </button>
            {view.waHref && (
              <a className="btn-secondary btn-sm inline-flex items-center gap-1.5" href={view.waHref} target="_blank" rel="noopener noreferrer" data-testid="opinion-whatsapp">
                <Icon name="enviar" className="h-4 w-4" /> Enviar por WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
      {(view.state === "ninguna" || view.state === "caducada") && (
        <div className="mt-2">
          <p className="text-sm text-ink-600">{view.state === "caducada" ? "El enlace anterior caducó sin respuesta." : "Un mensaje corto con unas estrellas y un comentario opcional, para saber cómo le fue al cliente."}</p>
          {canRequest ? <div className="mt-2">{ask}</div> : <p className="mt-1 text-xs text-ink-600">Quien gestiona clientes puede pedirla.</p>}
        </div>
      )}
      {msg?.error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {msg.error}
        </p>
      )}
    </section>
  );
}
