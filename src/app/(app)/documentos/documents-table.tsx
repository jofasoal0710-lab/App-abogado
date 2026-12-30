import Link from "next/link";
import { MoreMenu } from "@/components/more-menu";
import { ConfirmButton } from "@/components/form";
import { EmptyState } from "@/components/ui";
import type { CurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatBytes } from "@/lib/file-types";
import { deleteDocumentAction } from "./actions";
import { can } from "@/lib/permissions";
import { TagBar } from "@/components/tag-bar";
import type { TagRow } from "@/lib/tags-db";
import { addDocumentTagAction, removeDocumentTagAction } from "../etiquetas/actions";

export type DocRow = {
  id: number;
  name: string;
  category: string | null;
  sizeBytes: number;
  createdAt: Date;
  uploader: string | null;
  matterId: number;
  matterNumber: string;
  /** Trozo del texto con [[ ]] alrededor de lo buscado (solo al buscar). */
  snippet?: string | null;
  tags?: TagRow[];
};

export function DocumentsTable({
  rows,
  user,
  showMatter = true,
  tagOptions,
}: {
  rows: DocRow[];
  user: CurrentUser;
  showMatter?: boolean;
  /** Etiquetas existentes: si se pasan, cada documento muestra su barra de etiquetas. */
  tagOptions?: TagRow[];
}) {
  if (rows.length === 0) return (
      <EmptyState title="Sin documentos">
        Sube el primero con «Subir documento», o desde la pestaña Documentos de un expediente. Si buscabas uno, prueba con otra palabra.
      </EmptyState>
    );
  return (
    <div tabIndex={0} className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Documento</th>
            {showMatter && <th>Expediente</th>}
            <th>Categoría</th>
            <th>Subido por</th>
            <th>Fecha</th>
            <th className="text-right">Tamaño</th>
            <th className="w-px max-sm:sticky max-sm:right-0 max-sm:bg-surface" />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <td>
                <Link className="link" href={`/documentos/${d.id}`}>
                  {d.name}
                </Link>
                {d.snippet && d.snippet.includes("[[") && <Snippet text={d.snippet} />}
                {tagOptions && (
                  <div className="mt-1">
                    <TagBar tags={d.tags ?? []} options={tagOptions} add={addDocumentTagAction.bind(null, d.id)} remove={removeDocumentTagAction.bind(null, d.id)} label={`el documento ${d.name}`} compact />
                  </div>
                )}
              </td>
              {showMatter && (
                <td>
                  <Link className="link" href={`/expedientes/${d.matterId}?tab=documentos`}>
                    {d.matterNumber}
                  </Link>
                </td>
              )}
              <td>{d.category ?? "—"}</td>
              <td>{d.uploader ?? "—"}</td>
              <td className="whitespace-nowrap">{formatDate(d.createdAt)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{formatBytes(d.sizeBytes)}</td>
              <td className="whitespace-nowrap max-sm:sticky max-sm:right-0 max-sm:bg-surface max-sm:shadow-[-10px_0_10px_-10px_rgba(0,0,0,0.25)]">
                <div className="flex items-center gap-1">
                <a className="btn-ghost btn-sm" href={`/api/documentos/${d.id}`} aria-label={`Descargar ${d.name}`}>
                  Descargar
                </a>
                {can(user, "documentos.borrar") && (
                  <MoreMenu label={`Más acciones de «${d.name}»`}>
                    <form action={deleteDocumentAction.bind(null, d.id)}>
                      <ConfirmButton message={`¿Eliminar «${d.name}»? El archivo se borrará definitivamente.`} className="btn-ghost btn-sm text-red-700">
                        Borrar documento
                      </ConfirmButton>
                    </form>
                  </MoreMenu>
                )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Muestra el trozo del documento donde aparece lo buscado, con las palabras resaltadas. */
function Snippet({ text }: { text: string }) {
  const parts = text.replace(/\s+/g, " ").split(/(\[\[[^\]]*\]\])/);
  return (
    <p className="mt-0.5 max-w-xl text-xs text-ink-600">
      …
      {parts.map((p, i) =>
        p.startsWith("[[") ? (
          <mark key={i} className="rounded bg-amber-100 px-0.5 text-inherit dark:bg-amber-500/25">
            {p.slice(2, -2)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
      …
    </p>
  );
}
