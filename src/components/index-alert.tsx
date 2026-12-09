import Link from "next/link";
import { formatDate } from "@/lib/dates";
import type { IndexState } from "@/lib/notary-index";
import type { Quincena } from "@/lib/notary-period";

/** Aviso de índices notariales sin presentar en INDEX. */
export function IndexAlert({ pending }: { pending: { q: Quincena; state: IndexState }[] }) {
  if (pending.length === 0) return null;
  const late = pending.some((p) => p.state.kind === "vencido");
  const first = pending[0].q.key;
  return (
    <div
      role="status"
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${late ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
    >
      <div className="min-w-0">
        <p className="font-medium">{late ? "Índice notarial vencido sin presentar en INDEX" : "Índice notarial pendiente de presentar en INDEX"}</p>
        <ul className="mt-1 space-y-0.5">
          {pending.map(({ q, state }) => (
            <li key={q.key}>
              {q.label}
              {"due" in state && ` · ${state.kind === "vencido" ? "venció" : "vence"} el ${formatDate(state.due)}`}
            </li>
          ))}
        </ul>
      </div>
      <Link href={`/notaria/indice?q=${first}`} className={late ? "btn-danger" : "btn-secondary"}>
        {pending.length > 1 ? "Abrir el primer índice pendiente" : "Abrir el índice y registrar la presentación"}
      </Link>
    </div>
  );
}
