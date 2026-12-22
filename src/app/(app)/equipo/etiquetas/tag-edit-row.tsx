"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { MAX_TAG_NAME, TAG_COLORS } from "@/lib/tags";
import type { TagRow } from "@/lib/tags-db";
import { updateTagAction } from "../../etiquetas/actions";

export function TagEditRow({ tag }: { tag: TagRow }) {
  return (
    <ActionForm action={updateTagAction.bind(null, tag.id)} className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`tag-name-${tag.id}`}>Nombre de la etiqueta {tag.name}</label>
      <input id={`tag-name-${tag.id}`} name="name" className="input w-40" defaultValue={tag.name} maxLength={MAX_TAG_NAME} required />
      <label className="sr-only" htmlFor={`tag-color-${tag.id}`}>Color de la etiqueta {tag.name}</label>
      <select id={`tag-color-${tag.id}`} name="color" className="input w-auto" defaultValue={tag.color}>
        {Object.entries(TAG_COLORS).map(([k, v]) => (
          <option key={k} value={k}>{v.label}</option>
        ))}
      </select>
      <SubmitButton className="btn-secondary btn-sm">Guardar</SubmitButton>
    </ActionForm>
  );
}
