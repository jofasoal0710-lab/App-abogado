"use client";

import { useActionState } from "react";
import { restoreTrashAction, type TrashState } from "./actions";

export function RestoreButton({ auditId, label }: { auditId: number; label: string }) {
  const [state, action, pending] = useActionState(restoreTrashAction.bind(null, auditId), {} as TrashState);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <button className="btn-secondary btn-sm tap" disabled={pending || !!state.ok} aria-label={`Recuperar ${label}`} data-testid="recuperar">
        {state.ok ? "Recuperado" : pending ? "Recuperando…" : "Recuperar"}
      </button>
      {state.ok && <span className="text-xs text-green-800" role="status">{state.ok}</span>}
      {state.error && <span className="max-w-xs text-right text-xs text-red-700" role="alert">{state.error}</span>}
    </form>
  );
}
