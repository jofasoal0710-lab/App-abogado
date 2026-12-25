"use client";

import { useActionState, useState } from "react";
import { sendOpinionAction, type OpinionState } from "./actions";

const LABELS = ["Muy mal", "Mal", "Regular", "Bien", "Excelente"];

export function OpinionForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<OpinionState, FormData>(sendOpinionAction, undefined);
  const [rating, setRating] = useState(0);
  if (state?.done) {
    return (
      <p className="mt-6 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-4 text-sm text-emerald-800" role="status" data-testid="opinion-gracias">
        ¡Gracias! Recibimos su opinión.
      </p>
    );
  }
  return (
    <form action={action} className="mt-6 space-y-4 text-left">
      <input type="hidden" name="t" value={token} />
      <input type="hidden" name="rating" value={rating || ""} />
      <fieldset>
        <legend className="sr-only">Calificación de 1 a 5 estrellas</legend>
        <div className="flex justify-center gap-1" role="radiogroup" aria-label="Calificación">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} ${n === 1 ? "estrella" : "estrellas"}: ${LABELS[n - 1]}`}
              onClick={() => setRating(n)}
              className={`h-12 w-12 rounded-md text-3xl leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${n <= rating ? "text-amber-500" : "text-ink-300"}`}
              data-testid={`estrella-${n}`}
            >
              ★
            </button>
          ))}
        </div>
        <p className="mt-1 h-5 text-center text-sm text-ink-700" aria-live="polite">{rating ? LABELS[rating - 1] : ""}</p>
      </fieldset>
      <label className="block text-sm">
        <span className="label">Comentario (opcional)</span>
        <textarea name="comment" className="input" rows={4} maxLength={1000} data-testid="opinion-comentario" />
      </label>
      {state?.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending} data-testid="opinion-enviar">
        {pending ? "Enviando…" : "Enviar mi opinión"}
      </button>
    </form>
  );
}
