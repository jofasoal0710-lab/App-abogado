import type { Metadata } from "next";
import { count, desc, gte, sql } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { assistantExamples, assistantFeedback } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { isLearnable, LEARNABLE, LEARNABLE_KINDS } from "@/lib/assistant-learning";
import { learningEnabled } from "@/lib/assistant-memory";
import { changeExampleKindAction, deleteExampleAction, forgetAllAction, setLearningAction } from "./actions";

export const metadata: Metadata = { title: "Aprendizaje del asistente" };

const VIA: Record<string, string> = { reglas: "Reglas", aprendido: "Corrección recordada", modelo: "Deducido por el modelo" };
const kindLabel = (k: string) => (isLearnable(k) ? LEARNABLE[k] : k === "orden" ? "Acciones (crear, registrar…)" : k === "accion" ? "Acciones sobre la app" : k === "ayuda" ? "Ayuda" : k);

export default async function LearningPage() {
  await requirePermission("equipo.gestionar");
  const since = sql`now() - interval '30 days'`;
  const [learn, examples, byKind, byVia] = await Promise.all([
    learningEnabled(),
    db.select().from(assistantExamples).orderBy(desc(assistantExamples.createdAt)).limit(300),
    db
      .select({ kind: assistantFeedback.kind, total: count(), good: sql<number>`count(*) filter (where ${assistantFeedback.helpful})`.mapWith(Number) })
      .from(assistantFeedback)
      .where(gte(assistantFeedback.createdAt, since))
      .groupBy(assistantFeedback.kind)
      .orderBy(desc(count())),
    db
      .select({ via: assistantFeedback.via, total: count(), good: sql<number>`count(*) filter (where ${assistantFeedback.helpful})`.mapWith(Number) })
      .from(assistantFeedback)
      .where(gte(assistantFeedback.createdAt, since))
      .groupBy(assistantFeedback.via),
  ]);
  const total = byKind.reduce((a, r) => a + r.total, 0);
  const good = byKind.reduce((a, r) => a + r.good, 0);
  const pct = (g: number, t: number) => (t ? `${Math.round((g / t) * 100)} %` : "—");

  return (
    <div className="space-y-6">
      <PageHeader title="Aprendizaje del asistente" subtitle="El asistente aprende de las correcciones del despacho, dentro de la app y sin servicios externos." />

      <section className="card space-y-3 p-5">
        <h2 className="text-base font-semibold text-ink-900">Cómo aprende</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-700">
          <li>Debajo de cada respuesta aparece «¿Te sirvió? 👍 👎». Con 👎 se elige qué se buscaba y el asistente responde de nuevo; la próxima vez que alguien pregunte algo casi igual, responderá así.</li>
          <li>Cuando no reconoce una pregunta, un modelo estadístico (clasificador bayesiano) entrenado con frases de ejemplo y con estas correcciones decide qué tipo de pregunta es, o propone opciones.</li>
          <li>Solo se guarda la pregunta enmascarada: sin números, sin números de expediente y sin palabras que no sean del español ni nombres de clientes o del equipo. Las valoraciones se guardan sin el texto.</li>
        </ul>
        <form action={setLearningAction} className="flex flex-wrap items-center gap-3 border-t border-ink-100 pt-3">
          <label className="flex items-center gap-2 text-sm font-medium text-ink-800">
            <input type="checkbox" name="learn" defaultChecked={learn} data-testid="aprender-activo" />
            Aprender de las correcciones del despacho
          </label>
          <button className="btn-secondary btn-sm">Guardar</button>
          {!learn && <span className="text-xs text-ink-600">Apagado: usa lo ya aprendido, pero no guarda ejemplos nuevos.</span>}
        </form>
      </section>

      <section className="card p-5" data-testid="aprendizaje-valoraciones">
        <h2 className="text-base font-semibold text-ink-900">Valoraciones de los últimos 30 días</h2>
        {total === 0 ? (
          <p className="mt-2 text-sm text-ink-600">Todavía nadie ha valorado respuestas.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-700">
              <span className="text-2xl font-semibold text-ink-900">{pct(good, total)}</span> de respuestas útiles ({good} de {total}).
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <table className="w-full text-sm">
                <caption className="pb-1 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">Por tipo de pregunta</caption>
                <tbody className="divide-y divide-ink-100">
                  {byKind.map((r) => (
                    <tr key={r.kind}>
                      <td className="py-1.5 text-ink-800">{kindLabel(r.kind)}</td>
                      <td className="py-1.5 text-right tabular-nums text-ink-700">
                        {pct(r.good, r.total)} <span className="text-ink-500">({r.total})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full text-sm">
                <caption className="pb-1 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">Por cómo se entendió</caption>
                <tbody className="divide-y divide-ink-100">
                  {byVia.map((r) => (
                    <tr key={r.via}>
                      <td className="py-1.5 text-ink-800">{VIA[r.via] ?? r.via}</td>
                      <td className="py-1.5 text-right tabular-nums text-ink-700">
                        {pct(r.good, r.total)} <span className="text-ink-500">({r.total})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="card p-5" data-testid="aprendizaje-ejemplos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink-900">Lo aprendido ({examples.length})</h2>
          {examples.length > 0 && (
            <form action={forgetAllAction}>
              <button className="btn-secondary btn-sm text-red-700">Olvidar todo lo aprendido</button>
            </form>
          )}
        </div>
        {examples.length === 0 ? (
          <EmptyState title="Aún no ha aprendido nada">Cuando alguien corrija una respuesta con 👎, aparecerá aquí.</EmptyState>
        ) : (
          <ul className="mt-3 divide-y divide-ink-100">
            {examples.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-2 text-sm" data-testid="ejemplo-aprendido">
                <span className="min-w-0 flex-1 font-mono text-ink-800">«{e.text}»</span>
                <form action={changeExampleKindAction.bind(null, e.id)} className="flex items-center gap-1">
                  <select name="kind" defaultValue={e.kind} className="input py-1 text-xs" aria-label={`Tipo de pregunta para «${e.text}»`}>
                    {LEARNABLE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {LEARNABLE[k]}
                      </option>
                    ))}
                  </select>
                  <button className="btn-secondary btn-sm">Cambiar</button>
                </form>
                <span className="text-xs text-ink-500">
                  {e.source === "confirmado" ? "Confirmado" : "Corrección"} · {formatDate(e.createdAt)}
                </span>
                <form action={deleteExampleAction.bind(null, e.id)}>
                  <button className="btn-secondary btn-sm" aria-label={`Olvidar «${e.text}»`}>
                    Olvidar
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
