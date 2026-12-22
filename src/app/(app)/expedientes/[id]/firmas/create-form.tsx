"use client";

import { useState, useTransition } from "react";
import { createSignatureAction, type SignCreateState } from "./actions";

export function CreateSignatureForm({ matterId, docs }: { matterId: number; docs: { id: number; name: string }[] }) {
  const [state, setState] = useState<SignCreateState>();
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => setState(await createSignatureAction(matterId, undefined, fd)));
  }
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  };
  return (
    <div>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-6" data-testid="form-firma">
        <div className="sm:col-span-3">
          <label className="label" htmlFor="sig-title">Qué se firma</label>
          <input id="sig-title" name="title" className="input" maxLength={120} required placeholder="Ej.: Poder especial judicial" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="sig-doc">Documento (PDF o imagen)</label>
          <select id="sig-doc" name="documentId" className="input" defaultValue="">
            <option value="">Sin documento (solo constancia)</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sig-days">Días válido</label>
          <input id="sig-days" name="days" className="input" inputMode="numeric" defaultValue="7" />
        </div>
        <div className="sm:col-span-6">
          <button className="btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear enlace de firma"}</button>
        </div>
      </form>
      {state?.error && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.link && (
        <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm" role="status" data-testid="firma-creada">
          <p className="font-semibold">Enlace creado para «{state.title}», válido {state.days} días. Se muestra una sola vez.</p>
          <p className="mt-2 break-all font-mono text-xs" data-testid="firma-enlace">{state.link}</p>
          <p className="mt-2">Contraseña: <strong className="font-mono" data-testid="firma-clave">{state.password}</strong></p>
          <p className="mt-1 text-xs text-ink-700">Mándale el enlace y la contraseña por canales distintos (por ejemplo, el enlace por WhatsApp y la contraseña por llamada).</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => copy("enlace", state.link!)}>{copied === "enlace" ? "✓ Enlace copiado" : "Copiar enlace"}</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => copy("clave", state.password!)}>{copied === "clave" ? "✓ Contraseña copiada" : "Copiar contraseña"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
