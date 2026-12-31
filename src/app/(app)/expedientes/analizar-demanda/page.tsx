import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { HelpButton } from "@/components/help/help-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { Breadcrumbs } from "@/components/ui";
import { db } from "@/db";
import { demandIntakes } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { startIntakeAction } from "./actions";

export const metadata: Metadata = { title: "Analizar una demanda recibida" };

/** Entrada para una demanda que llega de afuera (PDF o Word) sin que haya expediente todavía. */
export default async function AnalyzeIncomingDemandPage() {
  const user = await requireUser();
  const waiting = await db.select({ id: demandIntakes.id, name: demandIntakes.name, createdAt: demandIntakes.createdAt }).from(demandIntakes).where(eq(demandIntakes.createdById, user.id)).orderBy(desc(demandIntakes.createdAt)).limit(10);
  return (
    <>
      <Breadcrumbs items={[{ label: "Expedientes", href: "/expedientes" }, { label: "Analizar una demanda recibida" }]} />
      <div className="flex items-center gap-2" data-tour="titulo">
        <h1 className="font-serif text-2xl font-semibold">Analizar una demanda recibida</h1>
        <HelpButton />
      </div>
      <p className="mt-1 max-w-3xl text-sm text-ink-600">
        Sube la demanda que llegó (PDF o Word) aunque todavía no tengas expediente. La app lee las partes, el juzgado y el número del expediente judicial, busca si alguna parte ya es
        cliente tuyo y si ya existe el expediente, y te lo muestra para que lo confirmes antes de crear nada.
      </p>

      <section className="card card-pad mt-6" aria-labelledby="subir">
        <h2 id="subir" className="font-semibold">1. Sube la demanda</h2>
        <ActionForm action={startIntakeAction} className="mt-3 space-y-4">
          <label className="block max-w-xl">
            <span className="label">Archivo (PDF, Word, RTF o texto)</span>
            <input className="input" type="file" name="file" accept=".pdf,.doc,.docx,.rtf,.odt,.txt" data-testid="demanda-archivo" />
          </label>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-brand-700">O pegar el texto de la demanda (por ejemplo, si es un escaneo)</summary>
            <textarea className="input mt-2 min-h-40 font-mono text-xs" name="text" aria-label="Texto de la demanda" placeholder="Pega aquí el texto completo de la demanda. Si subes un archivo, se usa el archivo." />
          </details>
          <SubmitButton pendingText="Leyendo la demanda…">Leer la demanda</SubmitButton>
        </ActionForm>
      </section>

      {waiting.length > 0 && (
        <section className="card mt-6" aria-labelledby="esperando" data-testid="demandas-en-espera">
          <h2 id="esperando" className="border-b border-ink-100 px-5 py-3 font-semibold">Pendientes de confirmar</h2>
          <ul className="divide-y divide-ink-100">
            {waiting.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>
                  <span className="font-medium">{w.name}</span>
                  <span className="ml-2 text-ink-500">{formatDateTime(w.createdAt)}</span>
                </span>
                <Link className="btn-secondary btn-sm" href={`/expedientes/analizar-demanda/${w.id}`}>Revisar</Link>
              </li>
            ))}
          </ul>
          <p className="px-5 pb-3 text-xs text-ink-500">Si no las confirmas, se borran solas a los 7 días.</p>
        </section>
      )}
    </>
  );
}
