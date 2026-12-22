"use client";

import { useState, useTransition } from "react";
import { portalPaymentNoticeAction, portalSendMessageAction, type PortalFormState } from "./actions";

/** Mensaje del cliente al despacho sobre un expediente. */
export function MessageForm({ matterId }: { matterId: number }) {
  // Sin «action» del formulario: así, si el servidor rechaza el mensaje, lo escrito no se borra.
  const [state, setState] = useState<PortalFormState>();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const r = await portalSendMessageAction(matterId, undefined, fd);
      setState(r);
      if (r?.ok) setBody("");
    });
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-2" data-testid={`form-mensaje-${matterId}`}>
      <label className="label" htmlFor={`msg-${matterId}`}>Escribe al despacho</label>
      <textarea id={`msg-${matterId}`} name="body" className="input min-h-20" maxLength={2000} required placeholder="Tu consulta o lo que necesitas avisar" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary btn-sm" disabled={pending}>{pending ? "Enviando…" : "Enviar mensaje"}</button>
        {state?.ok && <p className="text-sm text-emerald-700" role="status">{state.ok}</p>}
        {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      </div>
    </form>
  );
}

/** «Ya pagué»: el cliente deja el comprobante de su pago para que el despacho lo confirme. */
export function PayNoticeForm({ invoiceId, outstanding, number }: { invoiceId: number; outstanding: string; number: string }) {
  const [state, setState] = useState<PortalFormState>();
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => setState(await portalPaymentNoticeAction(invoiceId, undefined, fd)));
  }
  return (
    <details className="mt-2 rounded-md border border-ink-200 p-3 text-sm" data-testid={`ya-pague-${invoiceId}`}>
      <summary className="cursor-pointer font-medium text-brand-700">Ya pagué esta factura</summary>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`pay-amount-${invoiceId}`}>Monto pagado</label>
          <input id={`pay-amount-${invoiceId}`} name="amount" className="input" inputMode="decimal" defaultValue={outstanding} required />
        </div>
        <div>
          <label className="label" htmlFor={`pay-ref-${invoiceId}`}>Número de comprobante</label>
          <input id={`pay-ref-${invoiceId}`} name="reference" className="input" maxLength={40} required placeholder="Ej.: SINPE 2026121234" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`pay-note-${invoiceId}`}>Nota (opcional)</label>
          <input id={`pay-note-${invoiceId}`} name="note" className="input" maxLength={300} />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button className="btn-primary btn-sm" disabled={pending} aria-label={`Avisar el pago de la factura ${number}`}>{pending ? "Enviando…" : "Avisar del pago"}</button>
          {state?.ok && <p className="text-sm text-emerald-700" role="status">{state.ok}</p>}
          {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
        </div>
      </form>
    </details>
  );
}
