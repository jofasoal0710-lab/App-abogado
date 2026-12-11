"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { IMPORT_FIELDS, type ImportField, type Mapping, type PreviewRow } from "@/lib/import-clients";
import { previewImportAction, readImportFileAction, runImportAction, type PreviewResult } from "./actions";

type Sheet = { headers: string[]; rows: string[][]; fileName: string };
type Summary = Extract<PreviewResult, { summary: unknown }>["summary"];

const STATUS: Record<PreviewRow["status"], { label: string; cls: string }> = {
  nuevo: { label: "Nuevo", cls: "badge-green" },
  existe: { label: "Ya existe", cls: "badge-blue" },
  repetido: { label: "Repetido", cls: "badge-amber" },
  error: { label: "Con error", cls: "badge-red" },
};

/** Asistente de importación en tres pasos: archivo → columnas → revisar y guardar. */
export function ImportWizard() {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; summary: Summary } | null>(null);
  const [done, setDone] = useState<{ clients: number; matters: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [pending, start] = useTransition();

  const fields = Object.keys(IMPORT_FIELDS) as ImportField[];

  if (done) {
    return (
      <div className="card card-pad space-y-3" role="status">
        <h2 className="font-serif text-lg font-semibold">Importación terminada</h2>
        <p className="text-sm">
          Se crearon <strong>{done.clients}</strong> cliente(s) y <strong>{done.matters}</strong> expediente(s).
          {done.skipped > 0 && ` Se omitieron ${done.skipped} fila(s) con errores.`}
        </p>
        <p className="text-xs text-ink-600">Los clientes importados pueden tener datos incompletos (fecha de nacimiento, estado civil…): la app te los pedirá al editar cada ficha.</p>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-primary" href="/clientes">
            Ver clientes
          </Link>
          <Link className="btn-secondary" href="/expedientes">
            Ver expedientes
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300" role="alert">
          {error}
        </p>
      )}

      <section className="card card-pad space-y-3" aria-labelledby="paso1">
        <h2 id="paso1" className="font-semibold">
          1. Archivo
        </h2>
        <p className="text-sm text-ink-600">
          La primera fila debe tener los títulos de las columnas (por ejemplo: Nombre, Cédula, Correo, Teléfono, Dirección). Si una fila trae además un «Asunto», se crea un expediente para ese cliente. Hasta 500 filas.
        </p>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            setError(null);
            setPreview(null);
            start(async () => {
              const r = await readImportFileAction(fd);
              if ("error" in r) {
                setError(r.error);
                setSheet(null);
                return;
              }
              setSheet({ headers: r.headers, rows: r.rows, fileName: r.fileName });
              setMapping(r.mapping);
            });
          }}
        >
          <label className="sr-only" htmlFor="import-file">
            Archivo de Excel o CSV
          </label>
          <input id="import-file" type="file" name="file" required accept=".xlsx,.csv,.txt,.xls" className="block max-w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-ink-100 file:px-3 file:py-2 file:text-sm" />
          <button className="btn-primary" disabled={pending}>
            {pending && !sheet ? "Leyendo…" : "Leer archivo"}
          </button>
        </form>
      </section>

      {sheet && (
        <section className="card card-pad space-y-3" aria-labelledby="paso2">
          <h2 id="paso2" className="font-semibold">
            2. ¿Qué hay en cada columna?
          </h2>
          <p className="text-sm text-ink-600">
            «{sheet.fileName}»: {sheet.rows.length} fila(s). Propusimos cada dato según los títulos; corrige lo que haga falta. El nombre y la cédula son obligatorios.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map((f) => (
              <div key={f}>
                <label className="label" htmlFor={`map-${f}`}>
                  {IMPORT_FIELDS[f].label}
                  {IMPORT_FIELDS[f].required && " *"}
                </label>
                <select
                  id={`map-${f}`}
                  className="input"
                  value={mapping[f] ?? ""}
                  onChange={(e) => {
                    setPreview(null);
                    setMapping((m) => {
                      const next = { ...m };
                      if (e.target.value === "") delete next[f];
                      else next[f] = Number(e.target.value);
                      return next;
                    });
                  }}
                >
                  <option value="">— No importar —</option>
                  {sheet.headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                      {sheet.rows[0]?.[i] ? ` (ej.: ${sheet.rows[0][i].slice(0, 30)})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => {
              setError(null);
              start(async () => {
                const r = await previewImportAction(sheet.rows, mapping);
                if ("error" in r) setError(r.error);
                else setPreview({ rows: r.preview, summary: r.summary });
              });
            }}
          >
            {pending && !preview ? "Revisando…" : "Revisar filas"}
          </button>
        </section>
      )}

      {sheet && preview && (
        <section className="card" aria-labelledby="paso3">
          <div className="space-y-2 border-b border-ink-100 px-5 py-3">
            <h2 id="paso3" className="font-semibold">
              3. Revisar y guardar
            </h2>
            <ul className="flex flex-wrap gap-2 text-sm">
              <li className="badge-green">{preview.summary.newClients} clientes nuevos</li>
              <li className="badge-blue">{preview.summary.matters} expedientes</li>
              {preview.summary.existing > 0 && <li className="badge-blue">{preview.summary.existing} ya existían</li>}
              {preview.summary.repeated > 0 && <li className="badge-amber">{preview.summary.repeated} repetidos en el archivo</li>}
              {preview.summary.errors > 0 && <li className="badge-red">{preview.summary.errors} con errores (se omitirán)</li>}
            </ul>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Mostrar solo las filas con avisos
            </label>
          </div>
          <div className="max-h-[28rem] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Fila</th>
                  <th>Estado</th>
                  <th>Cliente</th>
                  <th>Identificación</th>
                  <th>Expediente</th>
                  <th>Avisos</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows
                  .filter((r) => !onlyProblems || r.messages.length)
                  .map((r) => (
                    <tr key={r.line}>
                      <td className="tabular-nums">{r.line}</td>
                      <td>
                        <span className={STATUS[r.status].cls}>{STATUS[r.status].label}</span>
                      </td>
                      <td>{r.client.name || "—"}</td>
                      <td className="tabular-nums">{r.client.taxId ?? "—"}</td>
                      <td>{r.matter ? `${r.matter.title} (${r.matter.area})` : "—"}</td>
                      <td className="text-xs text-ink-700">{r.messages.join(" ") || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-100 px-5 py-3">
            <button
              type="button"
              className="btn-primary"
              disabled={pending || preview.summary.newClients + preview.summary.matters === 0}
              onClick={() => {
                setError(null);
                start(async () => {
                  const r = await runImportAction(sheet.rows, mapping);
                  if ("error" in r) setError(r.error);
                  else setDone(r);
                });
              }}
            >
              {pending ? "Importando…" : `Importar ${preview.summary.newClients} cliente(s) y ${preview.summary.matters} expediente(s)`}
            </button>
            <span className="text-xs text-ink-600">Se guarda todo junto: si algo falla, no se guarda nada.</span>
          </div>
        </section>
      )}
    </div>
  );
}
