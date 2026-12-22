"use client";

import { useRef } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { addWritingCommentAction, deleteWritingCommentAction, toggleWritingCommentAction } from "../comments-actions";

export type CommentView = { id: number; author: string | null; quote: string; body: string; resolved: boolean; when: string; mine: boolean };

export function WritingComments({ writingId, comments, canDeleteAny }: { writingId: number; comments: CommentView[]; canDeleteAny: boolean }) {
  const quoteRef = useRef<HTMLTextAreaElement>(null);
  const open = comments.filter((c) => !c.resolved);
  const done = comments.filter((c) => c.resolved);

  function useSelection() {
    const text = window.getSelection()?.toString().trim().slice(0, 500) ?? "";
    if (quoteRef.current) quoteRef.current.value = text;
  }

  const item = (c: CommentView) => (
    <li key={c.id} className="px-4 py-3 text-sm" data-testid="comentario">
      {c.quote && <blockquote className="mb-1 border-l-2 border-ink-300 pl-2 text-xs italic text-ink-600">«{c.quote}»</blockquote>}
      <p className="whitespace-pre-wrap text-ink-900">{c.body}</p>
      <p className="mt-1 text-xs text-ink-600">{c.author ?? "Alguien"} · {c.when}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={toggleWritingCommentAction.bind(null, c.id)}>
          <button className="btn-secondary btn-sm" data-testid={c.resolved ? "reabrir-comentario" : "resolver-comentario"}>{c.resolved ? "Reabrir" : "Marcar como resuelto"}</button>
        </form>
        {(c.mine || canDeleteAny) && (
          <form action={deleteWritingCommentAction.bind(null, c.id)}>
            <ConfirmButton message="¿Borrar este comentario?" className="btn-ghost btn-sm text-red-700">Borrar</ConfirmButton>
          </form>
        )}
      </div>
    </li>
  );

  return (
    <section className="no-print card mt-4" aria-labelledby="comentarios-h" data-testid="comentarios">
      <div className="flex items-baseline justify-between border-b border-ink-100 px-4 py-3">
        <h2 id="comentarios-h" className="text-sm font-semibold text-ink-900">Comentarios del equipo</h2>
        <span className={open.length ? "badge-amber" : "badge-gray"}>{open.length} por atender</span>
      </div>
      {comments.length === 0 && <p className="px-4 py-3 text-sm text-ink-600">Todavía no hay comentarios. Selecciona un párrafo del documento y pulsa «Usar el texto seleccionado» para comentarlo.</p>}
      {open.length > 0 && <ul className="divide-y divide-ink-100">{open.map(item)}</ul>}
      {done.length > 0 && (
        <details className="border-t border-ink-100">
          <summary className="cursor-pointer px-4 py-2 text-sm text-ink-700">{done.length} resuelto{done.length === 1 ? "" : "s"}</summary>
          <ul className="divide-y divide-ink-100">{done.map(item)}</ul>
        </details>
      )}
      <ActionForm action={addWritingCommentAction.bind(null, writingId)} className="space-y-2 border-t border-ink-100 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="label" htmlFor="c-quote">Fragmento al que te refieres (opcional)</label>
          <button type="button" className="btn-ghost btn-sm" onClick={useSelection} data-testid="usar-seleccion">Usar el texto seleccionado</button>
        </div>
        <textarea ref={quoteRef} id="c-quote" name="quote" className="input min-h-14" maxLength={500} />
        <label className="label" htmlFor="c-body">Comentario</label>
        <textarea id="c-body" name="body" className="input min-h-20" maxLength={2000} required />
        <SubmitButton className="btn-secondary">Agregar comentario</SubmitButton>
      </ActionForm>
    </section>
  );
}
