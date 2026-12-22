import { dismissUndoAction, undoDeleteAction } from "@/app/(app)/papelera/actions";
import { pendingUndo } from "@/lib/trash";

/** «Se borró X. Deshacer»: aparece unos minutos después de borrar algo que la papelera puede devolver. */
export async function UndoBanner() {
  const u = await pendingUndo();
  if (!u) return null;
  return (
    <div className="no-print mx-auto mb-3 flex max-w-6xl flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-200 bg-white px-4 py-2 text-sm shadow-sm" role="status" data-testid="aviso-deshacer">
      <span className="min-w-0 break-words">
        Se borró: <strong>{u.label}</strong>
      </span>
      <span className="flex items-center gap-2">
        <form action={undoDeleteAction.bind(null, u.id)}>
          <button className="btn-primary btn-sm tap" data-testid="deshacer">Deshacer</button>
        </form>
        <form action={dismissUndoAction}>
          <button className="btn-ghost btn-sm tap" aria-label="Cerrar este aviso">Cerrar</button>
        </form>
      </span>
    </div>
  );
}
