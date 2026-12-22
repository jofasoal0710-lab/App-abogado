"use client";

import { useActionState } from "react";
import { verifyBackupAction } from "./actions";

/** Comprueba una copia (se puede abrir, está completa y es del mismo esquema) sin tocar la base de datos. */
export function VerifyForm({ keys }: { keys: string[] }) {
  const [state, action, pending] = useActionState(verifyBackupAction, undefined);
  if (keys.length === 0) return null;
  return (
    <section className="card card-pad mb-6" data-testid="verificar-respaldo">
      <h2 className="mb-1 font-serif text-lg font-semibold">Comprobar una copia</h2>
      <p className="mb-3 text-sm text-ink-600">Abre la copia y revisa que está completa y es de esta versión de la app. No toca la base de datos. Para una restauración de prueba completa, usa una base vacía (ver la guía de despliegue).</p>
      <form action={action} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="verify-key">Copia</label>
          <select id="verify-key" name="key" className="input" defaultValue={keys[0]}>
            {keys.map((k) => (
              <option key={k} value={k}>{k.replace("respaldos/", "")}</option>
            ))}
          </select>
        </div>
        <button className="btn-primary" disabled={pending}>{pending ? "Comprobando…" : "Comprobar"}</button>
      </form>
      {state && "error" in state && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
      {state && "result" in state && (
        <div className="mt-4" data-testid="verificacion-resultado" role="status">
          <p className={`mb-2 text-sm font-semibold ${state.result.ok ? "text-emerald-700" : "text-red-700"}`}>
            {state.result.ok ? `✓ Copia correcta: ${state.result.tables} tablas y ${state.result.rows} filas.` : "✗ La copia tiene problemas."}
          </p>
          <ul className="space-y-1 text-sm">
            {state.result.checks.map((c) => (
              <li key={c.label}>
                <span aria-hidden="true">{c.ok ? "✓" : "✗"}</span> <strong>{c.label}:</strong> {c.detail}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
