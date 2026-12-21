"use client";

import { useActionState, useState, useTransition } from "react";
import { Field } from "@/components/ui";
import { copyText } from "@/lib/clipboard";
import { createShareAction, revokeShareAction } from "./share-actions";

export type ShareRow = { id: number; label: string; status: "activo" | "revocado" | "caducado"; hasPassword: boolean; expires: string; views: number; lastView: string | null };

function CopyBtn({ text, children }: { text: string; children: React.ReactNode }) {
  const [state, setState] = useState<"si" | "no" | null>(null);
  return (
    <button type="button" className="btn-secondary btn-sm" onClick={async () => setState((await copyText(text)) ? "si" : "no")}>
      {state === "si" ? "✓ Copiado" : state === "no" ? "No se pudo copiar" : children}
    </button>
  );
}

function Revoke({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="btn-ghost btn-sm text-red-700" disabled={pending} onClick={() => start(async () => setErr((await revokeShareAction(id)).error ?? null))}>
        {pending ? "…" : "Revocar"}
      </button>
      {err && <span className="ml-2 text-xs text-red-700">{err}</span>}
    </>
  );
}

const STATUS = { activo: "bg-emerald-50 text-emerald-800", revocado: "bg-ink-100 text-ink-600", caducado: "bg-amber-50 text-amber-900" } as const;

export function SharePanel({ documentId, rows }: { documentId: number; rows: ShareRow[] }) {
  const [state, action, pending] = useActionState(createShareAction.bind(null, documentId), undefined);
  return (
    <section className="card card-pad mt-4" data-testid="compartir-grabacion" aria-labelledby="compartir-h">
      <h2 id="compartir-h" className="font-serif text-lg font-semibold">Compartir con el cliente</h2>
      <p className="mt-1 text-sm text-ink-600">El cliente ve solo esta grabación, sin cuenta y sin acceso al resto del expediente. El enlace caduca y puedes revocarlo cuando quieras.</p>
      <form action={action} className="mt-4 grid gap-3 sm:grid-cols-[1fr_9rem]">
        <Field label="¿Para quién es?" hint="Solo lo ves tú; ayuda a distinguir los enlaces.">
          <input className="input" name="label" maxLength={60} placeholder="Nombre del cliente" required />
        </Field>
        <Field label="Válido (días)">
          <input className="input" name="days" inputMode="numeric" defaultValue="7" />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="password" defaultChecked /> Pedir una contraseña (te la muestro una vez para que se la envíes por otro medio)
        </label>
        <div className="sm:col-span-2">
          <button className="btn-primary" disabled={pending}>{pending ? "Creando…" : "Crear enlace"}</button>
        </div>
      </form>
      {state?.error && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
      {state?.link && (
        <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status" data-testid="enlace-grabacion">
          <p className="font-medium">Enlace para {state.label} (válido {state.days} {state.days === 1 ? "día" : "días"}). Cópialo ahora: no se volverá a mostrar.</p>
          <input readOnly value={state.link} className="input mt-2 font-mono text-xs" aria-label="Enlace para ver la grabación" onFocus={(e) => e.currentTarget.select()} data-testid="enlace-grabacion-url" />
          {state.password && (
            <p className="mt-3">
              Contraseña: <code className="rounded bg-white px-2 py-1 font-mono text-base text-ink-900" data-testid="enlace-grabacion-clave">{state.password}</code>
              <span className="mt-1 block text-xs">Envíala por un medio distinto al del enlace (por ejemplo, el enlace por correo y la contraseña por WhatsApp).</span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyBtn text={state.link}>Copiar enlace</CopyBtn>
            {state.password && <CopyBtn text={state.password}>Copiar contraseña</CopyBtn>}
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Enlaces creados">
          <table className="table">
            <thead>
              <tr><th>Para</th><th>Estado</th><th>Vence</th><th>Vistas</th><th><span className="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid="fila-enlace">
                  <td>{r.label}{r.hasPassword && <span className="ml-1 text-xs text-ink-500" title="Con contraseña">🔒</span>}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status]}`}>{r.status === "activo" ? "Activo" : r.status === "revocado" ? "Revocado" : "Caducado"}</span></td>
                  <td>{r.expires}</td>
                  <td>{r.views}{r.lastView ? <span className="block text-xs text-ink-500">última: {r.lastView}</span> : null}</td>
                  <td className="text-right">{r.status === "activo" && <Revoke id={r.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
