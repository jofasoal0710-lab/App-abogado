import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { CopyButton } from "@/components/copy-button";
import { ConfirmButton } from "@/components/form";
import { EmptyState } from "@/components/ui";
import { db } from "@/db";
import { matterCitations } from "@/db/schema";
import { citationText, legalBasis, NEXUS_URL, normReference, SCIJ_URL } from "@/lib/normativa";
import { OpenRegistry } from "../registros/open-registry";
import { articleNumbersFrom } from "@/lib/law-parser";
import { articlesByNumber, loadedLaws } from "@/lib/laws";
import { ArticleBody, articleLabel } from "./law-text";
import { deleteCitationAction } from "./actions";
import { OpenExplorerButton } from "./explorador";

/** Pestaña «Normativa» del expediente: normas citadas, que forman el fundamento de derecho de los escritos. */
export async function CitationsPanel({ matterId }: { matterId: number }) {
  const rows = await db.select().from(matterCitations).where(eq(matterCitations.matterId, matterId)).orderBy(asc(matterCitations.id));
  const basis = legalBasis(rows);
  // Texto de los artículos citados, si la ley está cargada en la app.
  const loaded = await loadedLaws();
  const texts = new Map(
    await Promise.all(
      rows.map(async (c) => {
        const law = c.normKey ? loaded.get(c.normKey) : undefined;
        return [c.id, law ? await articlesByNumber(law.id, articleNumbersFrom(c.articles)) : []] as const;
      }),
    ),
  );
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <section className="card lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-5 py-3">
          <h2 className="font-serif text-lg font-semibold">Fundamento de derecho</h2>
          {rows.length > 0 && <CopyButton text={basis} label="Copiar fundamento" className="btn-secondary btn-sm" />}
        </div>
        {rows.length === 0 ? (
          <EmptyState title="Aún no hay normas citadas">
            Cita aquí las normas del caso: los escritos que generes desde este expediente traerán el «Fundamento de derecho» ya redactado.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-ink-100">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-sm">
                <div className="max-w-prose">
                  <p className="text-ink-800">{citationText(c)}</p>
                  {(texts.get(c.id) ?? []).length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-brand-700">Ver el texto</summary>
                      <div className="mt-2 space-y-3 rounded-md bg-ink-50 p-3">
                        {texts.get(c.id)!.map((a) => (
                          <div key={a.id}>
                            <p className="mb-1 text-xs font-semibold text-ink-700">{articleLabel(a.number)}</p>
                            <ArticleBody body={a.body} />
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <OpenRegistry url={SCIJ_URL} label="SCIJ" reference={normReference({ name: c.normName, number: c.normNumber })} />
                  <OpenRegistry url={NEXUS_URL} label="Jurisprudencia" reference={normReference({ name: c.normName, number: c.normNumber })} />
                  <form action={deleteCitationAction.bind(null, matterId, c.id)}>
                    <ConfirmButton message="¿Quitar esta cita del expediente?" className="btn-ghost btn-sm text-red-700">
                      Quitar
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
            Se usa como «Fundamento de derecho» al <Link className="link" href={`/formularios?expediente=${matterId}`}>generar un escrito</Link> de este expediente.
          </p>
        )}
      </section>

      <section className="card card-pad h-fit lg:col-span-2">
        <h2 className="mb-1 font-serif text-lg font-semibold">Citar normas</h2>
        <p className="mb-4 text-sm text-ink-600">
          Busca por palabras o por artículo, recorre las leyes por capítulos y agrega a la bandeja los artículos que necesites, de una o de varias leyes. Al terminar,
          cítalos todos a la vez.
        </p>
        <OpenExplorerButton context={{ kind: "matter", matterId }} label="Buscar y agregar normas" className="btn-primary w-full sm:w-auto" />
        <p className="mt-3 text-xs text-ink-500">También puedes agregar a mano un reglamento, un decreto o un voto que no esté en la app.</p>
      </section>
    </div>
  );
}
