import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { HelpButton } from "@/components/help/help-button";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Breadcrumbs } from "@/components/ui";
import { db } from "@/db";
import { demandIntakes, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { areaLabels } from "@/lib/labels";
import { PROCESSES, type DemandAnalysis } from "@/lib/demand-analysis";
import { matchMatters, matchParties } from "@/lib/demand-intake-db";
import { proposeMatterTitle, type IntakeParty } from "@/lib/demand-intake";
import { formatId } from "@/lib/cr-id";
import { confirmIntakeAction, discardIntakeAction } from "../actions";

export const metadata: Metadata = { title: "Revisar la demanda recibida" };
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { actor: "Parte actora", demandado: "Parte demandada" };

/** Pantalla de revisión: lo que la app leyó, lo que ya existe en el despacho y lo que se va a crear. Nada se crea hasta confirmar. */
export default async function ReviewIntakePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [row] = await db.select().from(demandIntakes).where(and(eq(demandIntakes.id, id), eq(demandIntakes.createdById, user.id)));
  if (!row) notFound();
  const analysis = row.analysis as DemandAnalysis;
  const parties = row.parties as IntakeParty[];
  const [matches, matterMatches, team] = await Promise.all([
    matchParties(user, parties),
    matchMatters(user, analysis.caseNumber),
    db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
  ]);
  const process = PROCESSES[analysis.process];
  // Lo más habitual: nos notifican una demanda y el cliente es la única parte demandada.
  const defendants = parties.map((p, i) => ({ p, i })).filter((x) => x.p.role === "demandado");
  const known = matches.findIndex((m) => m.exact);
  const defaultOurs = defendants.length === 1 ? defendants[0].i : known >= 0 ? known : -1;
  const ours = defaultOurs >= 0 ? parties[defaultOurs] : null;
  const title = proposeMatterTitle(analysis, ours, parties.filter((_, i) => i !== defaultOurs));
  const existingMatter = matterMatches[0] ?? null;

  return (
    <>
      <Breadcrumbs items={[{ label: "Expedientes", href: "/expedientes" }, { label: "Analizar una demanda recibida", href: "/expedientes/analizar-demanda" }, { label: "Revisar" }]} />
      <div className="flex items-center gap-2" data-tour="titulo">
        <h1 className="font-serif text-2xl font-semibold">Revisar la demanda recibida</h1>
        <HelpButton />
      </div>
      <p className="mt-1 text-sm text-ink-600">Archivo: <span className="font-medium">{row.name}</span>. Revisa lo que se leyó: nada se crea hasta que confirmes.</p>

      <section className="card card-pad mt-6" aria-labelledby="leido" data-testid="demanda-leida">
        <h2 id="leido" className="font-semibold">Lo que se leyó</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-ink-500">Proceso</dt><dd>{process.label}</dd></div>
          <div><dt className="text-ink-500">Plazo para contestar</dt><dd>{process.days} días hábiles ({process.ref})</dd></div>
          <div><dt className="text-ink-500">Juzgado</dt><dd>{analysis.court ?? "No se encontró"}</dd></div>
          <div><dt className="text-ink-500">Expediente judicial</dt><dd>{analysis.caseNumber ?? "No se encontró"}</dd></div>
          <div><dt className="text-ink-500">Hechos y pretensiones</dt><dd>{analysis.facts.length} hechos · {analysis.claims.length} pretensiones</dd></div>
          <div><dt className="text-ink-500">Cuantía estimada</dt><dd>{analysis.estimate ? analysis.estimate.text : analysis.claimAmounts[0] ? analysis.claimAmounts[0].text : "No se encontró"}</dd></div>
        </dl>
        {parties.length === 0 && <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">No se pudieron leer las partes. Puedes continuar escribiendo el nombre del cliente a mano abajo, o pegar el texto de la demanda en una nueva lectura.</p>}
      </section>

      <ActionForm action={confirmIntakeAction.bind(null, id)} className="mt-6 space-y-6">
        <section className="card card-pad" aria-labelledby="partes">
          <h2 id="partes" className="font-semibold">2. ¿Cuál de las partes es nuestro cliente?</h2>
          <p className="mt-1 text-sm text-ink-600">Si no es la parte demandada (por ejemplo, vamos a presentar la demanda), marca a la parte actora: la app solo crea el expediente y adjunta el documento.</p>
          <div className="mt-4 space-y-4">
            {matches.map((m, i) => (
              <fieldset key={i} className="rounded-lg border border-ink-200 p-4" data-testid={`parte-${i}`}>
                <legend className="px-1 text-xs font-medium uppercase tracking-wide text-ink-500">{ROLE[m.party.role]}</legend>
                <label className="flex items-center gap-2 font-medium">
                  <input type="radio" name="ours" value={i} defaultChecked={i === defaultOurs} required />
                  Es nuestro cliente
                </label>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block"><span className="label">Nombre</span><input className="input" name={`name_${i}`} defaultValue={m.party.name} /></label>
                  <label className="block">
                    <span className="label">Cédula {m.party.idRaw && !m.ident ? <span className="text-red-700">(no parece válida)</span> : null}</span>
                    <input className="input" name={`id_${i}`} defaultValue={m.ident ? formatId(m.ident.idType, m.ident.value) : (m.party.idRaw ?? "")} placeholder="1-1234-5678" />
                  </label>
                </div>
                <label className="mt-3 block max-w-xl">
                  <span className="label">Cliente en el despacho</span>
                  <select className="input" name={`client_${i}`} defaultValue={m.exact ? `existing:${m.exact.id}` : "new"}>
                    {m.exact && <option value={`existing:${m.exact.id}`}>Ya es cliente: {m.exact.name} (misma cédula)</option>}
                    {m.similar.map((c) => <option key={c.id} value={`existing:${c.id}`}>Parecido: {c.name}{c.taxId ? ` · ${formatId(null, c.taxId)}` : ""}</option>)}
                    <option value="new">Crear un cliente nuevo con estos datos</option>
                  </select>
                </label>
                {m.exact && <p className="mt-2 text-sm text-green-800" data-testid="ya-es-cliente">✓ Ya es cliente del despacho: {m.exact.name}.</p>}
                {m.hiddenExact && <p className="mt-2 text-sm text-amber-900">Ya existe un cliente con esa cédula, pero no tienes acceso a su ficha. Pide acceso a quien lo registró.</p>}
                {!m.exact && !m.hiddenExact && m.similar.length === 0 && <p className="mt-2 text-sm text-ink-600">No hay ningún cliente con esa cédula ni con un nombre parecido.</p>}
              </fieldset>
            ))}
            {parties.length === 0 && (
              <p className="text-sm text-ink-600">Escribe el cliente en <Link className="link" href="/clientes/nuevo">Nuevo cliente</Link> y vuelve a leer la demanda.</p>
            )}
          </div>
        </section>

        <section className="card card-pad" aria-labelledby="exp">
          <h2 id="exp" className="font-semibold">3. Expediente</h2>
          <div className="mt-3 space-y-3" role="radiogroup" aria-label="Expediente">
            {matterMatches.map((m, k) => (
              <label key={m.id} className="flex items-start gap-2" data-testid="expediente-existente">
                <input type="radio" name="matter" value={`existing:${m.id}`} defaultChecked={k === 0} className="mt-1" />
                <span>Agregar la demanda al expediente existente <b>{m.number}</b> · {m.title} <span className="text-ink-500">({m.clientName}, mismo número judicial)</span></span>
              </label>
            ))}
            <label className="flex items-start gap-2">
              <input type="radio" name="matter" value="new" defaultChecked={!existingMatter} className="mt-1" />
              <span>Crear un expediente nuevo</span>
            </label>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="label">Título</span><input type="hidden" name="titleAuto" value={title} /><input className="input" name="title" defaultValue={title} /></label>
            <label className="block">
              <span className="label">Materia</span>
              <select className="input" name="area" defaultValue={process.area}>{Object.entries(areaLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="block">
              <span className="label">Responsable</span>
              <select className="input" name="responsibleId" defaultValue={user.id}>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            </label>
            <label className="block"><span className="label">Juzgado o tribunal</span><input className="input" name="court" defaultValue={analysis.court ?? ""} /></label>
            <label className="block"><span className="label">Número de expediente judicial</span><input className="input" name="courtCaseNumber" defaultValue={analysis.caseNumber ?? ""} /></label>
          </div>
          <p className="mt-2 text-xs text-ink-500">Estos datos solo se usan si creas un expediente nuevo.</p>
        </section>

        <section className="card card-pad">
          <label className="flex items-start gap-2">
            <input type="checkbox" name="contestar" defaultChecked className="mt-1" />
            <span>Preparar la contestación (si nuestro cliente es la parte demandada): abre la mesa de trabajo con los hechos y el plazo.</span>
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <SubmitButton pendingText="Creando…">Confirmar y continuar</SubmitButton>
          </div>
        </section>
      </ActionForm>

      <form action={discardIntakeAction.bind(null, id)} className="mt-4">
        <ConfirmButton message="¿Descartar esta demanda? Se borra el archivo y no se crea nada." className="btn-secondary btn-sm">Descartar</ConfirmButton>
      </form>
    </>
  );
}
