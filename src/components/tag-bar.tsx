import { ActionForm, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/actions";
import { MAX_TAG_NAME, tagChipClass } from "@/lib/tags";
import type { TagRow } from "@/lib/tags-db";

/**
 * Etiquetas de un expediente o documento: chips con «×» para quitar y un campo para añadir (con sugerencias
 * de las que ya existen). Las acciones se pasan ya ligadas al elemento.
 */
export function TagBar({
  tags,
  options,
  add,
  remove,
  label,
  compact = false,
}: {
  tags: TagRow[];
  options: TagRow[];
  add: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  remove: (tagId: number) => Promise<void>;
  label: string;
  compact?: boolean;
}) {
  const listId = `etiquetas-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="etiquetas">
      {tags.map((t) => (
        <span key={t.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tagChipClass(t.color)}`} data-testid="etiqueta">
          {t.name}
          <form action={remove.bind(null, t.id)} className="inline">
            <button type="submit" className="-mr-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full leading-none hover:bg-black/10" aria-label={`Quitar la etiqueta ${t.name} de ${label}`}>
              ×
            </button>
          </form>
        </span>
      ))}
      <details className="relative">
        <summary className="cursor-pointer list-none rounded-full border border-dashed border-ink-300 px-2 py-0.5 text-xs text-ink-700 hover:bg-ink-50" aria-label={`Añadir una etiqueta a ${label}`}>
          + Etiqueta
        </summary>
        <div className={`absolute left-0 z-20 mt-1 ${compact ? "w-56" : "w-64"} rounded-lg border border-ink-200 bg-surface p-3 shadow-lg`}>
          <ActionForm action={add} className="space-y-2" resetOnSuccess>
            <label className="label" htmlFor={`${listId}-in`}>Nombre de la etiqueta</label>
            <input id={`${listId}-in`} name="name" className="input" list={listId} maxLength={MAX_TAG_NAME} required placeholder="Ej.: urgente" autoComplete="off" />
            <datalist id={listId}>
              {options.filter((o) => !tags.some((t) => t.id === o.id)).map((o) => (
                <option key={o.id} value={o.name} />
              ))}
            </datalist>
            <SubmitButton className="btn-primary btn-sm" pendingText="Añadiendo…">Añadir</SubmitButton>
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

/** Chips de solo lectura (listas). */
export function TagChips({ tags }: { tags: TagRow[] }) {
  if (!tags.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid="etiquetas-lista">
      {tags.map((t) => (
        <span key={t.id} className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tagChipClass(t.color)}`}>
          {t.name}
        </span>
      ))}
    </span>
  );
}
