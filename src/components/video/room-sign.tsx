"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { cancelRoomSignatureAction, requestRoomSignatureAction } from "@/app/(app)/expedientes/[id]/video/actions";
import type { View } from "./call-controller";

/** Botón de la abogada, junto al documento que presenta: pide al cliente que lo firme dentro de la llamada. */
export function AskSignatureButton({ roomId, documentId }: { roomId: number; documentId: number }) {
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className="btn-secondary btn-sm tap" disabled={pending} data-testid="pedir-firma" onClick={() => start(async () => setMsg(await requestRoomSignatureAction(roomId, documentId)))}>
        {pending ? "Pidiendo…" : "Pedir firma"}
      </button>
      {msg?.error && (
        <span className="basis-full text-sm text-red-700" role="alert">
          {msg.error}
        </span>
      )}
    </>
  );
}

/** Estado de la firma para la abogada: esperando o firmada, con la opción de retirar la solicitud. */
export function SignHostBar({ roomId, sign }: { roomId: number; sign: NonNullable<View["sign"]> }) {
  const [pending, start] = useTransition();
  return (
    <section className={`mt-3 rounded-2xl border p-3 text-sm ${sign.status === "firmada" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`} role="status" data-testid="firma-estado" data-status={sign.status}>
      {sign.status === "firmada" ? (
        <p>
          ✓ <strong>{sign.signer ?? "El cliente"}</strong> firmó «{sign.title}». Queda guardada en la pestaña Firmas del expediente.
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            Esperando la firma de «{sign.title}»… El cliente ya ve el aviso en su pantalla.
          </p>
          <button type="button" className="btn-secondary btn-sm tap" disabled={pending} data-testid="retirar-firma" onClick={() => start(async () => void (await cancelRoomSignatureAction(roomId)))}>
            Retirar solicitud
          </button>
        </div>
      )}
    </section>
  );
}

/** Lo que ve el cliente: un aviso con «Firmar ahora», y la firma en pantalla completa sin salir de la llamada. */
export function SignGuestPrompt({ roomId, peer, sign }: { roomId: number; peer: string | null; sign: NonNullable<View["sign"]> }) {
  const [open, setOpen] = useState(false);
  const signed = sign.status === "firmada";
  // Una vez firmada, se cierra sola unos segundos después para volver a la llamada.
  useEffect(() => {
    if (!open || !signed) return;
    const t = setTimeout(() => setOpen(false), 3500);
    return () => clearTimeout(t);
  }, [open, signed]);
  return (
    <>
      {/* Flotante, por encima de un documento a pantalla completa (z-60): en el teléfono el aviso no puede quedar tapado. */}
      {createPortal(
        <section className={`fixed inset-x-3 bottom-3 z-[65] mx-auto max-w-xl rounded-2xl border p-3 text-sm shadow-lg ${signed ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-brand-200 bg-brand-50 text-ink-900"}`} role="status" data-testid="firma-aviso" data-status={sign.status}>
          {signed ? (
            <p>✓ Firmó «{sign.title}». ¡Gracias!</p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                Le piden firmar: <strong>{sign.title}</strong>
              </p>
              <button type="button" className="btn-primary btn-sm tap" onClick={() => setOpen(true)} data-testid="firmar-ahora">
                Firmar ahora
              </button>
            </div>
          )}
        </section>,
        document.body,
      )}
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={`Firmar: ${sign.title}`} data-testid="firma-pantalla">
            <div className="flex items-center justify-between gap-2 border-b border-ink-100 p-2">
              <p className="min-w-0 truncate text-sm font-medium text-ink-900">{sign.title}</p>
              <button type="button" className="btn-secondary btn-sm tap shrink-0" onClick={() => setOpen(false)} data-testid="volver-llamada">
                Volver a la llamada
              </button>
            </div>
            {/* Mismo origen: /firmar es la pantalla de firma de siempre; la ruta deja listo el acceso a esta solicitud. */}
            <iframe title={`Firmar: ${sign.title}`} src={`/api/video/${roomId}/firma?p=${encodeURIComponent(peer ?? "")}`} className="min-h-0 w-full flex-1 border-0" data-testid="firma-marco" />
          </div>,
          document.body,
        )}
    </>
  );
}
