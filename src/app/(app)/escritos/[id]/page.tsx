import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { LegalDocument } from "@/components/legal-document";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { deeds, demandAnalyses, matters, users, writingComments } from "@/db/schema";
import { and } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { formatDateTime, todayISO } from "@/lib/dates";
import { getTemplate } from "@/lib/forms/templates";
import { pendingItems } from "@/lib/docx-export";
import { logRead } from "@/lib/read-audit";
import { getAccessibleWriting } from "@/lib/writings";
import { createWritingFollowUpAction, deleteWritingAction } from "../actions";
import { addBusinessDaysCR } from "@/lib/cr-holidays";
import { PrintButton } from "./print-button";
import { WritingComments, type CommentView } from "./comments";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Escrito" };

export default async function WritingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ creado?: string; guardado?: string; vista?: string; revisar?: string; restaurado?: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const w = await getAccessibleWriting(user, id);
  if (!w) notFound();
  const tpl = getTemplate(w.templateKey);
  const sp = await searchParams;
  const vista = sp.vista === "pdf" || sp.vista === "word" ? sp.vista : "documento";
  const [matter] = w.matterId ? await db.select({ id: matters.id, number: matters.number }).from(matters).where(eq(matters.id, w.matterId)) : [];
  const [deed] = await db.select({ id: deeds.id, number: deeds.number }).from(deeds).where(and(eq(deeds.writingId, w.id), eq(deeds.notaryId, user.id)));
  if (w.matterId) await logRead(user, { matterId: w.matterId, kind: "documento", detail: `Escrito: ${w.title}` });
  const commentRows = await db
    .select({ c: writingComments, author: users.name })
    .from(writingComments)
    .leftJoin(users, eq(users.id, writingComments.authorId))
    .where(eq(writingComments.writingId, w.id))
    .orderBy(asc(writingComments.createdAt));
  const commentViews: CommentView[] = commentRows.map(({ c, author }) => ({ id: c.id, author, quote: c.quote, body: c.body, resolved: c.resolvedAt !== null, when: formatDateTime(c.createdAt), mine: c.authorId === user.id }));
  const blocks = tpl ? tpl.render(w.values) : [];
  const pending = pendingItems(blocks);
  const [analysis] = w.matterId ? await db.select({ id: demandAnalyses.id }).from(demandAnalyses).where(eq(demandAnalyses.writingId, w.id)) : [];

  return (
    <>
      <PageHeader
        title={w.title}
        subtitle={
          <>
            {tpl?.title ?? w.templateKey}
            {matter && (
              <>
                {" · "}
                <Link href={`/expedientes/${matter.id}?tab=escritos`} className="link">
                  {matter.number}
                </Link>
              </>
            )}
            {` · actualizado ${formatDateTime(w.updatedAt)}`}
          </>
        }
        actions={
          <>
            {deed && (
              <Link href={`/notaria/escrituras/${deed.id}`} className="btn-secondary">
                Protocolo · N.º {deed.number}
              </Link>
            )}
            {analysis && w.matterId && (
              <Link href={`/expedientes/${w.matterId}/contestar/${analysis.id}`} className="btn-secondary">
                Volver a las respuestas
              </Link>
            )}
            <Link href={`/escritos/${w.id}/editar`} className="btn-secondary">
              Corregir
            </Link>
            <Link href={`/escritos/${w.id}/versiones`} className="btn-secondary" data-testid="versiones">
              Versiones
            </Link>
            <a href={`/api/escritos/${w.id}/doc`} download className="btn-primary" data-testid="descargar-word">
              Descargar Word (.docx)
            </a>
            <a href={`/api/escritos/${w.id}/pdf`} className="btn-secondary">
              Descargar PDF
            </a>
            <PrintButton />
          </>
        }
      />
      {sp.restaurado && (
        <p role="status" className="no-print mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Versión restaurada. La que había antes quedó guardada en «Versiones», por si quieres volver a ella.
        </p>
      )}
      {(sp.creado || sp.guardado) && (
        <p role="status" className="no-print mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {sp.creado ? "Documento generado." : "Cambios guardados."} Revísalo; si algo no está bien, pulsa «Corregir» para volver a los campos.
        </p>
      )}
      {(sp.creado || sp.guardado) && matter && (
        <section className="no-print mb-4 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 dark:border-brand-500/30 dark:bg-brand-500/10" aria-labelledby="seguimiento">
          <h2 id="seguimiento" className="font-medium">¿Revisar si resolvieron?</h2>
          <p className="text-sm text-ink-700">Cuando presentes este escrito, deja un recordatorio en Control de plazos para revisar si el juzgado ya resolvió (por defecto, en 15 días hábiles).</p>
          <ActionForm action={createWritingFollowUpAction.bind(null, w.id)} className="mt-2 flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <label className="label" htmlFor="fu-title">Recordatorio</label>
              <input id="fu-title" name="title" className="input" defaultValue={`Revisar si resolvieron: ${w.title}`.slice(0, 250)} required />
            </div>
            <div>
              <label className="label" htmlFor="fu-due">Fecha</label>
              <input id="fu-due" name="due" type="date" className="input" defaultValue={addBusinessDaysCR(todayISO(), 15)} min={todayISO()} required />
            </div>
            <SubmitButton>Agregar a Control de plazos</SubmitButton>
          </ActionForm>
        </section>
      )}
      {tpl && (
        <section className={`no-print mb-4 rounded-lg border px-4 py-3 text-sm ${pending.length ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`} data-testid="lista-para-presentar">
          {pending.length ? (
            <>
              <p className="font-semibold">
                Antes de presentar: {pending.length} {pending.length === 1 ? "punto por completar" : "puntos por completar"}
              </p>
              <p className="mt-0.5">En el Word aparecen resaltados en amarillo. Complétalos con «Corregir» (o en el propio Word) y revisa el escrito completo antes de firmarlo.</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {pending.slice(0, 12).map((p, i) => (
                  <li key={i}>
                    <span className="font-medium">{p.section}:</span> {p.text}
                  </li>
                ))}
                {pending.length > 12 && <li>… y {pending.length - 12} más.</li>}
              </ul>
            </>
          ) : (
            <p>
              <span className="font-semibold">Sin puntos pendientes.</span> Descarga el Word, revísalo, fírmalo y preséntalo.
            </p>
          )}
        </section>
      )}
      {tpl && (
        <nav aria-label="Vista" className="no-print mb-3 flex gap-1 border-b border-ink-200">
          {(
            [
              ["documento", "Documento"],
              ["pdf", "Vista PDF"],
              ["word", "Vista Word"],
            ] as const
          ).map(([k, label]) => (
            <Link
              key={k}
              href={`/escritos/${w.id}${k === "documento" ? "" : `?vista=${k}`}`}
              aria-current={vista === k ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${vista === k ? "border-brand-600 text-brand-700" : "border-transparent text-ink-500 hover:text-ink-800"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      {tpl && vista === "documento" && (
        <div className="card overflow-hidden">
          <LegalDocument blocks={blocks} />
        </div>
      )}
      {tpl && vista !== "documento" && (
        <div className="card overflow-hidden">
          <iframe
            title={vista === "pdf" ? "Vista del PDF" : "Vista del Word"}
            src={`/api/escritos/${w.id}/ver?formato=${vista}`}
            className="h-[85vh] w-full border-0 bg-ink-100"
          />
          <p className="border-t border-ink-100 px-4 py-2 text-xs text-ink-500">
            {vista === "pdf"
              ? "Así queda el PDF (carta, Times 12, márgenes de 2,5 cm). Si tu navegador no lo muestra aquí, usa «Descargar PDF»."
              : "Así se abrirá en Word (carta, Times New Roman 12, márgenes de 2,5 cm). «Descargar Word (.docx)» te da el archivo listo para editar, firmar y presentar."}
          </p>
        </div>
      )}
      {!tpl && (
        <p className="card card-pad text-sm text-ink-600">El formulario de este escrito ya no existe.</p>
      )}
      <WritingComments writingId={w.id} comments={commentViews} canDeleteAny={can(user, "equipo.gestionar")} />
      <form action={deleteWritingAction.bind(null, w.id)} className="no-print mt-4">
        <ConfirmButton message="¿Eliminar este escrito? No se puede deshacer." className="btn-ghost btn-sm text-red-700">
          Eliminar escrito
        </ConfirmButton>
      </form>
    </>
  );
}
