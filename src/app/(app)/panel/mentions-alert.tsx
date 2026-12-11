import { openMentionAction, markMentionsReadAction } from "../expedientes/actions";
import { formatDateTime } from "@/lib/dates";

type Mention = { id: number; matterId: number; createdAt: Date; body: string; author: string | null; number: string; title: string };

const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** Notas en las que alguien te avisó y que aún no abriste. */
export function MentionsAlert({ mentions, total }: { mentions: Mention[]; total: number }) {
  return (
    <section aria-labelledby="menciones-titulo" className="card mb-5 border-l-4 border-l-brand-600 p-4" data-testid="menciones">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="menciones-titulo" className="font-semibold text-ink-900">
          Te mencionaron en {total === 1 ? "una nota" : `${total} notas`}
        </h2>
        <form action={markMentionsReadAction}>
          <button className="btn-ghost btn-sm">Marcar todo como leído</button>
        </form>
      </div>
      <ul className="divide-y divide-ink-100">
        {mentions.map((m) => (
          <li key={m.id} className="py-2">
            <form action={openMentionAction.bind(null, m.id)}>
              <button className="w-full rounded-md px-1 py-1 text-left hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-brand-500">
                <span className="block text-sm text-ink-900">
                  <span className="font-medium">{m.author ?? "Alguien"}</span> en <span className="font-medium">{m.number}</span> · {m.title}
                </span>
                <span className="block text-sm text-ink-600">{clip(m.body)}</span>
                <span className="block text-xs text-ink-500">{formatDateTime(m.createdAt)}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
