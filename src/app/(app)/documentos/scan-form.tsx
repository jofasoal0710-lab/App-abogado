"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import type { ActionState } from "@/lib/actions";

type Page = { id: number; blob: Blob; url: string };
const MAX_PAGES = 20;
const MAX_SIDE = 1600;

/** Reduce la foto a ≤1600 px por lado en JPEG: un documento de 10 páginas pesa ~3 MB en vez de 40. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la foto"))), "image/jpeg", 0.82));
}

export function ScanForm({ action, defaultName }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; defaultName: string }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [state, formAction, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await action(prev, fd);
    // Guardado: se vacían las páginas para empezar otro documento.
    if (r?.ok)
      setPages((ps) => {
        ps.forEach((p) => URL.revokeObjectURL(p.url));
        return [];
      });
    return r;
  }, undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(defaultName);
  const nextId = useRef(1);
  const input = useRef<HTMLInputElement>(null);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    setBusy(true);
    try {
      const room = MAX_PAGES - pages.length;
      const files = [...list].filter((f) => f.type.startsWith("image/")).slice(0, room);
      if (list.length > room) setError(`Máximo ${MAX_PAGES} páginas por documento.`);
      const added: Page[] = [];
      for (const f of files) {
        const blob = await shrink(f);
        added.push({ id: nextId.current++, blob, url: URL.createObjectURL(blob) });
      }
      setPages((ps) => [...ps, ...added]);
    } catch {
      setError("No se pudo leer alguna de las fotos. Prueba de nuevo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const move = (i: number, d: number) =>
    setPages((ps) => {
      const j = i + d;
      if (j < 0 || j >= ps.length) return ps;
      const c = [...ps];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  const remove = (i: number) =>
    setPages((ps) => {
      URL.revokeObjectURL(ps[i].url);
      return ps.filter((_, k) => k !== i);
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("name", name);
        pages.forEach((p, i) => fd.append("page", new File([p.blob], `pagina-${i + 1}.jpg`, { type: "image/jpeg" })));
        startTransition(() => formAction(fd));
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <label className="btn-primary cursor-pointer">
          {pages.length ? "Agregar más páginas" : "Tomar fotos"}
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            onChange={(e) => addFiles(e.target.files)}
            disabled={busy || pages.length >= MAX_PAGES}
            data-testid="scan-input"
          />
        </label>
        <span className="text-sm text-ink-500" aria-live="polite">
          {busy ? "Procesando fotos…" : `${pages.length} de ${MAX_PAGES} páginas`}
        </span>
      </div>

      {pages.length > 0 && (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5" aria-label="Páginas del documento">
          {pages.map((p, i) => (
            <li key={p.id} className="card overflow-hidden" data-testid="scan-page">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Página ${i + 1}`} className="aspect-[3/4] w-full bg-ink-50 object-contain" />
              <div className="flex items-center justify-between gap-1 p-1.5">
                <span className="text-xs font-medium text-ink-700">Pág. {i + 1}</span>
                <span className="flex gap-0.5">
                  <button type="button" className="btn-ghost btn-sm touch-44 px-2" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir la página ${i + 1}`}>
                    ↑
                  </button>
                  <button type="button" className="btn-ghost btn-sm touch-44 px-2" onClick={() => move(i, 1)} disabled={i === pages.length - 1} aria-label={`Bajar la página ${i + 1}`}>
                    ↓
                  </button>
                  <button type="button" className="btn-ghost btn-sm touch-44 px-2 text-red-700" onClick={() => remove(i)} aria-label={`Quitar la página ${i + 1}`}>
                    ✕
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}

      {pages.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm">
            <span className="mb-1 block font-medium text-ink-800">Nombre del documento</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
          </label>
          <button type="submit" className="btn-primary" disabled={pending || busy}>
            {pending ? "Guardando…" : `Guardar PDF (${pages.length} ${pages.length === 1 ? "página" : "páginas"})`}
          </button>
        </div>
      )}
      {(error || state?.error) && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error ?? state?.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {state.ok}
        </p>
      )}
    </form>
  );
}
