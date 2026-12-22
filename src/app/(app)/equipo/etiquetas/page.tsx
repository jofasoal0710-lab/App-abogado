import type { Metadata } from "next";
import { ConfirmButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { tagChipClass } from "@/lib/tags";
import { allTags, tagUsage } from "@/lib/tags-db";
import { deleteTagAction } from "../../etiquetas/actions";
import { TagEditRow } from "./tag-edit-row";

export const metadata: Metadata = { title: "Etiquetas" };

export default async function TagsAdminPage() {
  await requirePermission("equipo.gestionar");
  const [list, usage] = await Promise.all([allTags(), tagUsage()]);
  return (
    <>
      <PageHeader title="Etiquetas" subtitle="Las etiquetas se crean al añadirlas a un expediente o documento. Aquí puedes cambiarles el nombre o el color, o borrarlas." />
      <div className="card" data-testid="admin-etiquetas">
        {list.length === 0 ? (
          <EmptyState title="Todavía no hay etiquetas">Añade una desde un expediente con «+ Etiqueta».</EmptyState>
        ) : (
          <ul className="divide-y divide-ink-100">
            {list.map((t) => {
              const u = usage.find((x) => x.id === t.id);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tagChipClass(t.color)}`}>{t.name}</span>
                  <span className="text-xs text-ink-600">
                    {u?.matters ?? 0} expedientes · {u?.documents ?? 0} documentos
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <TagEditRow tag={t} />
                    <form action={deleteTagAction.bind(null, t.id)}>
                      <ConfirmButton message={`¿Borrar la etiqueta «${t.name}»? Se quita de todos los expedientes y documentos.`} className="btn-ghost btn-sm text-red-700">
                        Borrar
                      </ConfirmButton>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
