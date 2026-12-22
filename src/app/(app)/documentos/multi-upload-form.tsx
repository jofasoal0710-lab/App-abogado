"use client";

import { useRef, useState } from "react";
import { Field } from "@/components/ui";
import { suggestCategory, suggestName } from "@/lib/upload-suggest";
import { finalizeUploadAction, prepareUploadAction, uploadDocumentAction } from "./actions";

type Row = { id: number; file: File; name: string; category: string; status: "pendiente" | "subiendo" | "listo" | "error"; error?: string };

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Subida de uno o varios documentos. Al elegir los archivos propone una categoría según su nombre y un nombre claro
 * cuando el del teléfono no dice nada (IMG_0042); cada fila se puede corregir antes de subir. Con S3 los archivos van
 * directo al almacenamiento; con disco local, por el servidor.
 */
export function MultiUploadForm({ matterId, categories, driver }: { matterId: number; categories: string[]; driver: "s3" | "local" }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  function pick(files: FileList | null) {
    if (!files || files.length === 0) return;
    const day = todayLocal();
    const counts = new Map<string, number>();
    const next: Row[] = [...files].map((file) => {
      const category = suggestCategory(file.name) ?? "";
      const key = category || "_";
      const n = (counts.get(key) ?? 0) + 1 + rows.filter((r) => (r.category || "_") === key).length;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return { id: ++seq.current, file, name: suggestName(file.name, category || null, day, n), category, status: "pendiente" };
    });
    setRows((r) => [...r.filter((x) => x.status !== "listo"), ...next]);
    if (input.current) input.current.value = "";
  }

  const patch = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  async function uploadOne(r: Row): Promise<void> {
    patch(r.id, { status: "subiendo", error: undefined });
    const name = r.name.trim() || r.file.name;
    const ext = /\.[^.]+$/.exec(r.file.name)?.[0] ?? "";
    const finalName = /\.[^.]+$/.test(name) ? name : name + ext;
    const file = new File([r.file], finalName, { type: r.file.type });
    try {
      if (driver === "s3") {
        const prep = await prepareUploadAction(matterId, { name: finalName, size: file.size, category: r.category || null });
        if ("error" in prep) return patch(r.id, { status: "error", error: prep.error });
        const res = await fetch(prep.url, { method: "PUT", body: file });
        if (!res.ok) return patch(r.id, { status: "error", error: `El almacenamiento rechazó la subida (HTTP ${res.status}).` });
        const fin = await finalizeUploadAction(prep.token);
        if (fin?.error) return patch(r.id, { status: "error", error: fin.error });
      } else {
        const fd = new FormData();
        fd.set("file", file);
        fd.set("category", r.category);
        const out = await uploadDocumentAction(matterId, {}, fd);
        if (out?.error) return patch(r.id, { status: "error", error: out.error });
      }
      patch(r.id, { status: "listo" });
    } catch {
      patch(r.id, { status: "error", error: "No se pudo subir. Revisa la conexión e inténtalo de nuevo." });
    }
  }

  async function uploadAll() {
    setBusy(true);
    try {
      for (const r of rows.filter((x) => x.status === "pendiente" || x.status === "error")) await uploadOne(r);
    } finally {
      setBusy(false);
    }
  }

  const todo = rows.filter((r) => r.status === "pendiente" || r.status === "error").length;
  const done = rows.filter((r) => r.status === "listo").length;

  return (
    <div className="card card-pad" data-testid="subida-multiple">
      <Field label="Archivos" hint="Máximo 25 MB cada uno. Puedes elegir varios a la vez, o tomar fotos desde el teléfono.">
        <input
          ref={input}
          className="input file:mr-3 file:rounded file:border-0 file:bg-ink-100 file:px-2 file:py-1"
          type="file"
          name="file"
          multiple
          disabled={busy}
          onChange={(e) => pick(e.target.files)}
          data-testid="archivos"
        />
      </Field>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Archivos por subir">
          {rows.map((r) => (
            <li key={r.id} className="rounded-lg border border-ink-200 p-2.5" data-testid="fila-subida">
              <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
                <div>
                  <label className="label" htmlFor={`n-${r.id}`}>Nombre</label>
                  <input id={`n-${r.id}`} className="input" value={r.name} maxLength={200} disabled={busy || r.status === "listo"} onChange={(e) => patch(r.id, { name: e.target.value })} data-testid="fila-nombre" />
                </div>
                <div>
                  <label className="label" htmlFor={`c-${r.id}`}>Categoría</label>
                  <select id={`c-${r.id}`} className="input" value={r.category} disabled={busy || r.status === "listo"} onChange={(e) => patch(r.id, { category: e.target.value })} data-testid="fila-categoria">
                    <option value="">Sin categoría</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className={r.status === "listo" ? "badge-green" : r.status === "error" ? "badge-red" : "badge-gray"} data-testid="fila-estado">
                    {r.status === "pendiente" ? "Por subir" : r.status === "subiendo" ? "Subiendo…" : r.status === "listo" ? "Subido" : "Error"}
                  </span>
                  {r.status !== "listo" && r.status !== "subiendo" && (
                    <button type="button" className="btn-secondary btn-sm tap" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} aria-label={`Quitar ${r.file.name}`}>
                      Quitar
                    </button>
                  )}
                </div>
              </div>
              {r.error && <p role="alert" className="mt-1 text-sm text-red-700">{r.error}</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {done > 0 && <span role="status" className="text-sm text-emerald-700" data-testid="subidos-ok">{done === 1 ? "1 documento subido." : `${done} documentos subidos.`}</span>}
        <button type="button" className="btn-primary tap" disabled={busy || todo === 0} onClick={uploadAll} data-testid="subir-todo">
          {busy ? "Subiendo…" : todo > 1 ? `Subir ${todo} documentos` : "Subir documento"}
        </button>
      </div>
    </div>
  );
}
