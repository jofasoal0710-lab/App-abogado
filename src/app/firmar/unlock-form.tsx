"use client";

import { useActionState } from "react";
import { unlockSignAction } from "./actions";

export function SignUnlockForm() {
  const [state, action, pending] = useActionState(unlockSignAction, undefined);
  return (
    <form action={action} className="mt-6 space-y-3 text-left" data-testid="form-clave-firma">
      <label className="label" htmlFor="sig-pass">Contraseña</label>
      <input id="sig-pass" name="password" type="password" className="input" autoComplete="off" autoCapitalize="none" required autoFocus />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Comprobando…" : "Abrir el documento"}</button>
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
    </form>
  );
}
