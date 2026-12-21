"use client";

import { useActionState } from "react";
import { unlockAction } from "./actions";

export function UnlockForm() {
  const [state, action, pending] = useActionState(unlockAction, undefined);
  return (
    <form action={action} className="mt-6 space-y-3 text-left" data-testid="form-clave">
      <label className="label" htmlFor="rec-pass">Contraseña</label>
      <input id="rec-pass" name="password" type="password" className="input" autoComplete="off" autoCapitalize="none" required autoFocus />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Comprobando…" : "Ver la grabación"}</button>
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
    </form>
  );
}
