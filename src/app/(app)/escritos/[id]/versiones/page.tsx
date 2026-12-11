import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { users, writingVersions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { toPlainText } from "@/lib/forms/engine";
import { getTemplate } from "@/lib/forms/templates";
import { diffStats, diffWords } from "@/lib/word-diff";
import { getAccessibleWriting } from "@/lib/writings";
import { restoreWritingVersionAction } from "../../actions";

export const metadata: Metadata = { title: "Versiones del escrito" };

const REASON: Record<string, string> = { correccion: "Corrección", contestacion: "Regenerado desde la demanda", restauracion: "Antes de restaurar otra versión" };

/** Historial del escrito: cada versión anterior, lo que cambió respecto de la siguiente y la opción de volver a ella. */
export default async function VersionsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const w = await getAccessibleWriting(user, id);
  if (!w) notFound();
  const sp = await searchParams;
  const tpl = getTemplate(w.templateKey);
  const versions = await db
    .select({ id: writingVersions.id, title: writingVersions.title, values: writingVersions.values, createdAt: writingVersions.createdAt, reason: writingVersions.reason, by: users.name })
    .from(writingVersions)
    .leftJoin(users, eq(users.id, writingVersions.createdById))
    .where(eq(writingVersions.writingId, id))
    .orderBy(desc(writingVersions.createdAt), desc(writingVersions.id))
    .limit(50);

  const text = (title: string, values: Record<string, string>) => (tpl ? `${title}\n\n${toPlainText(tpl.render(values))}` : title);
  const current = text(w.title, w.values);
  const selectedId = Number(sp.v) || versions[0]?.id;
  const idx = versions.findIndex((v) => v.id === selectedId);
  const selected = idx >= 0 ? versions[idx] : null;
  // Se compara la versión elegida con la que la reemplazó (la más nueva siguiente, o la actual).
  const newer = selected ? (idx === 0 ? { label: "la versión actual", text: current } : { label: `la versión del ${formatDateTime(versions[idx - 1].createdAt)}`, text: text(versions[idx - 1].title, versions[idx - 1].values) }) : null;
  const parts = selected && newer ? diffWords(text(selected.title, selected.values), newer.text) : [];
  const stats = diffStats(parts);

  return (
    <>
      <PageHeader
        title="Versiones del escrito"
        subtitle={w.title}
        actions={<Link href={`/escritos/${id}`} className="btn-ghost">← Volver al escrito</Link>}
      />
      {versions.length === 0 ? (
        <div className="card">
          <EmptyState title="Todavía no hay versiones anteriores">Cada vez que corrijas el escrito se guardará aquí cómo estaba antes, para compararlo o volver a él.</EmptyState>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
          <nav aria-label="Versiones anteriores" className="card self-start p-2">
            <ol className="space-y-1">
              {versions.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/escritos/${id}/versiones?v=${v.id}`}
                    aria-current={v.id === selected?.id ? "page" : undefined}
                    className={`block rounded-md px-3 py-2 text-sm ${v.id === selected?.id ? "bg-brand-50 text-brand-800" : "hover:bg-ink-50"}`}
                  >
                    <span className="block font-medium">{formatDateTime(v.createdAt)}</span>
                    <span className="block text-xs text-ink-500">
                      {REASON[v.reason] ?? v.reason}
                      {v.by ? ` · cambió ${v.by}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
          {selected && newer && (
            <section className="card p-5" aria-labelledby="diff-titulo">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="diff-titulo" className="font-semibold text-ink-900">
                    Versión del {formatDateTime(selected.createdAt)} comparada con {newer.label}
                  </h2>
                  <p className="text-sm text-ink-600">
                    <span className="diff-add rounded px-1">+{stats.added} palabras agregadas</span>{" "}
                    <span className="diff-del rounded px-1 no-underline">−{stats.removed} quitadas</span> al pasar de esta versión a {newer.label}.
                  </p>
                </div>
                <form action={restoreWritingVersionAction.bind(null, id, selected.id)}>
                  <ConfirmButton className="btn-primary btn-sm" message="¿Volver a esta versión? La versión actual quedará guardada en el historial.">
                    Restaurar esta versión
                  </ConfirmButton>
                </form>
              </div>
              {stats.added + stats.removed === 0 ? (
                <p className="text-sm text-ink-600">El texto no cambió (solo se volvió a guardar).</p>
              ) : (
                <div className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-md border border-ink-100 p-4 font-serif text-[15px] leading-relaxed" data-testid="diff">
                  {parts.map((p, i) =>
                    p.type === "same" ? (
                      <span key={i}>{p.text}</span>
                    ) : p.type === "add" ? (
                      <ins key={i} className="diff-add no-underline">
                        <span className="sr-only">[agregado: </span>
                        {p.text}
                        <span className="sr-only">]</span>
                      </ins>
                    ) : (
                      <del key={i} className="diff-del">
                        <span className="sr-only">[quitado: </span>
                        {p.text}
                        <span className="sr-only">]</span>
                      </del>
                    ),
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}
