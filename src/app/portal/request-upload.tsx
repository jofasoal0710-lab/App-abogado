"use client";

import { useActionState, useId } from "react";
import { portalUploadAction, type PortalUploadState } from "./actions";

/** Un documento pedido: el cliente elige el archivo y lo envía. */
export function RequestUpload({ itemId, label }: { itemId: number; label: string }) {
  const [state, action, pending] = useActionState<PortalUploadState, FormData>(portalUploadAction.bind(null, itemId), undefined);
  const id = useId();
  if (state?.ok) {
    return (
      <p className="text-sm text-green-700 dark:text-green-400" role="status">
        ✓ {state.ok}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input id={id} type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.docx" className="block max-w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-ink-100 file:px-3 file:py-2 file:text-sm" />
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? "Enviando…" : "Enviar"}
        </button>
      </div>
      {state?.error && (
        <p className="text-sm text-red-700 dark:text-red-400" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
