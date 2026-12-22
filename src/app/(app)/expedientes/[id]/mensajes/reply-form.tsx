"use client";

import { useState, useTransition } from "react";
import { replyToClientAction, type ReplyState } from "./actions";

export function ReplyForm({ matterId, shared }: { matterId: number; shared: boolean }) {
  // Sin «action» del formulario: si el servidor rechaza la respuesta, lo escrito no se borra.
  const [state, setState] = useState<ReplyState>();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const r = await replyToClientAction(matterId, undefined, fd);
      setState(r);
      if (r?.ok) setBody("");
    });
  }
  return (
    <form onSubmit={submit} className="space-y-2" data-testid="form-responder">
      <label className="label" htmlFor="reply-body">Responder al cliente</label>
      <textarea id="reply-body" name="body" className="input min-h-24" maxLength={2000} required disabled={!shared} value={body} onChange={(e) => setBody(e.target.value)} />
      {!shared && <p className="text-sm text-amber-800">El expediente no está compartido con el cliente: no podrá ver la respuesta.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending || !shared}>{pending ? "Enviando…" : "Enviar respuesta"}</button>
        {state?.ok && <p className="text-sm text-emerald-700" role="status">{state.ok}</p>}
        {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      </div>
    </form>
  );
}
