"use client";

import { useActionState, useId, useRef, useState } from "react";
import { portalUploadAction, type PortalUploadState } from "./actions";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx";
const sizeText = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Un documento pedido. Pensado para el teléfono: dos botones grandes («Tomar foto» y «Elegir archivo»),
 * el nombre del archivo elegido a la vista y un «Enviar» que no se activa hasta que haya algo que enviar.
 */
export function RequestUpload({ itemId, label }: { itemId: number; label: string }) {
  const [state, action, pending] = useActionState<PortalUploadState, FormData>(portalUploadAction.bind(null, itemId), undefined);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ name: string; size: number } | null>(null);

  if (state?.ok) {
    return (
      <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm font-medium text-green-800" role="status" data-testid="subida-ok">
        ✓ {state.ok}
      </p>
    );
  }

  const open = (camera: boolean) => {
    const el = input.current;
    if (!el) return;
    if (camera) {
      el.accept = "image/*";
      el.setAttribute("capture", "environment");
    } else {
      el.accept = ACCEPT;
      el.removeAttribute("capture");
    }
    el.click();
  };

  return (
    <form action={action} className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        name="file"
        required
        accept={ACCEPT}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          setPicked(f ? { name: f.name, size: f.size } : null);
        }}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => open(true)} className="btn-secondary min-h-12 w-full justify-center text-base" data-testid="tomar-foto">
          📷 Tomar foto
        </button>
        <button type="button" onClick={() => open(false)} className="btn-secondary min-h-12 w-full justify-center text-base" data-testid="elegir-archivo">
          📄 Elegir archivo
        </button>
      </div>
      {picked ? (
        <p className="break-all rounded-md bg-ink-50 px-3 py-2 text-sm text-ink-800" data-testid="archivo-elegido">
          Listo para enviar: <span className="font-medium">{picked.name}</span> ({sizeText(picked.size)})
        </p>
      ) : (
        <p className="text-xs text-ink-600">PDF, foto o Word. Si es en papel, tómale una foto con buena luz y que se lea todo.</p>
      )}
      <button className="btn-primary min-h-12 w-full justify-center text-base" disabled={pending || !picked} data-testid="enviar-doc">
        {pending ? "Enviando…" : "Enviar documento"}
      </button>
      {state?.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
