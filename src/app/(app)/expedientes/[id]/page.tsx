import type { Metadata } from "next";
import { ConflictAlert } from "@/components/conflict-alert";
import { findConflicts } from "@/lib/conflicts";
import { ContactButtons } from "@/components/contact-buttons";
import { RegistryPanel } from "../../registros/registry-panel";
import { CitationsPanel } from "../../normativa/citations-panel";
import { listMatterWritings } from "@/lib/writings";
import { can } from "@/lib/permissions";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { notFound } from "next/navigation";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { ReadBeacon } from "@/components/read-beacon";
import { MoreMenu } from "@/components/more-menu";
import { Badge, EmptyState, Field, PageHeader, Stat } from "@/components/ui";
import { toolForArea } from "@/lib/tools-catalog";
import { db } from "@/db";
import { documents, events, invoices, matterAccessLog, matterMembers, readAudit, matterNotes, matters, clients, roles, timeEntries, users } from "@/db/schema";
import { eventSelect } from "@/lib/agenda-data";
import { listAddableUsers, matterAccessSql } from "@/lib/access";
import { canManageMatterAccess } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { areaLabels, billingTypeLabels, entries, invoiceStatusLabels, matterStatusLabels } from "@/lib/labels";
import { formatDuration, formatMoney, invoiceTotals } from "@/lib/money";
import { DocumentsTable } from "../../documentos/documents-table";
import { UploadForm } from "../../documentos/upload-form";
import { EventsList } from "../../agenda/events-list";
import { TagBar } from "@/components/tag-bar";
import { overrideRate } from "@/lib/rates";
import { allTags, tagsForDocuments, tagsForMatters } from "@/lib/tags-db";
import { addMatterTagAction, removeMatterTagAction } from "../../etiquetas/actions";
import { TimeEntriesTable } from "../../horas/time-entries-table";
import { TimeEntryForm } from "../../horas/time-entry-form";
import { addNoteAction, changeStatusAction, deleteMatterAction, deleteNoteAction, saveCaseDataAction } from "../actions";
import { addMemberAction, removeMemberAction, setVisibilityAction } from "../access-actions";
import { READ_VERBS } from "@/lib/read-audit";
import { BillingTab } from "./billing-tab";
import { DictationButton } from "@/components/dictation-button";
import { MatterTabs } from "./matter-tabs";
import type { IconName } from "@/components/icons";
import { toggleDocumentPortalAction } from "../../clientes/portal-actions";
import { StartTimer } from "@/components/timer/timer-bar";
import { DocumentRequestsSection } from "./document-requests";
import { TimelineTab } from "./timeline-tab";
import { mentionableUsers } from "@/lib/mentions";
import { loadMatterFeedback } from "@/lib/feedback";
import { TrackRecent } from "@/components/track-recent";
import { MatterStrip } from "./matter-strip";
import { FeedbackCard } from "./opinion/feedback-card";

export const metadata: Metadata = { title: "Expediente" };

const TABS = [
  ["resumen", "Resumen"],
  ["historial", "Línea de tiempo"],
  ["notas", "Notas"],
  ["escritos", "Escritos"],
  ["documentos", "Documentos"],
  ["agenda", "Agenda"],
  ["normativa", "Normativa"],
  ["registros", "Registros"],
  ["horas", "Horas"],
  ["cobro", "Cobro"],
  ["facturas", "Facturas"],
  ["acceso", "Acceso"],
] as const;
type Tab = (typeof TABS)[number][0];
const TAB_META: Record<Tab, { icon: IconName; group: string }> = {
  resumen: { icon: "panel", group: "Expediente" },
  historial: { icon: "actividad", group: "Expediente" },
  notas: { icon: "nota", group: "Expediente" },
  escritos: { icon: "formularios", group: "Expediente" },
  documentos: { icon: "documentos", group: "Expediente" },
  agenda: { icon: "agenda", group: "Expediente" },
  normativa: { icon: "balanza", group: "Consulta" },
  registros: { icon: "registro", group: "Consulta" },
  horas: { icon: "horas", group: "Economía" },
  cobro: { icon: "cobro", group: "Economía" },
  facturas: { icon: "facturas", group: "Economía" },
  acceso: { icon: "llave", group: "Acceso" },
};

export default async function MatterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; tipo?: string; error?: string; nuevo?: string; plantilla?: string; generado?: string; notificacion?: string; cerrado?: string; serie?: string }>;
}) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as Tab) : "resumen";
  const seesBilling = can(user, "facturacion.ver");

  const [row] = await db
    .select({ matter: matters, client: clients, responsible: users.name })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .leftJoin(users, eq(users.id, matters.responsibleId))
    .where(and(eq(matters.id, id), matterAccessSql(user, matters.id)))
    .limit(1);
  if (!row) notFound(); // 404 también si existe pero no tienes acceso
  const { matter, client } = row;
  const canManage = canManageMatterAccess(user, matter);
  const [tagOptions, tagsByMatter] = await Promise.all([allTags(), tagsForMatters([id])]);
  const matterTagList = tagsByMatter.get(id) ?? [];
  // Contadores de las pestañas (una sola consulta).
  type Counts = { notas: number; escritos: number; documentos: number; agenda: number; overdue: number; facturas: number };
  const tabCounts = (
    await db.execute(sql`
    select
      (select count(*)::int from "matter_notes" where matter_id = ${id}) as notas,
      (select count(*)::int from "writings" where matter_id = ${id}) as escritos,
      (select count(*)::int from "documents" where matter_id = ${id}) as documentos,
      (select count(*)::int from "events" where matter_id = ${id} and not completed) as agenda,
      (select count(*)::int from "events" where matter_id = ${id} and not completed and starts_at < now()) as overdue,
      (select count(*)::int from "invoices" where matter_id = ${id}) as facturas`)
  ).rows[0] as Counts;

  // Estadísticas económicas (siempre visibles en la cabecera).
  const [pending] = await db
    .select({
      minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
      cents: sql<number>`coalesce(sum(round(${timeEntries.minutes}::bigint * ${timeEntries.rateCents} / 60.0)), 0)::float8`,
    })
    .from(timeEntries)
    .where(and(eq(timeEntries.matterId, id), eq(timeEntries.billable, true), isNull(timeEntries.invoiceId)));

  const matterInvoices = await db.query.invoices.findMany({
    where: eq(invoices.matterId, id),
    with: { items: true, payments: true },
    orderBy: desc(invoices.issueDate),
  });
  // «Facturado» y «cobrado» cuentan solo lo emitido (los borradores no son facturas todavía); las rectificativas
  // emitidas restan. Para no facturar dos veces los honorarios fijos, los borradores normales sí cuentan.
  const active = matterInvoices.filter((i) => i.status === "emitida" || i.status === "pagada");
  const forFixedFee = matterInvoices.filter((i) => i.status !== "anulada" && !(i.kind === "rectificativa" && i.status === "borrador"));
  const invoicedCents = active.reduce((s, i) => s + invoiceTotals(i.items, i.taxRate, i.withholdingRate).totalCents, 0);
  const invoicedSubtotal = forFixedFee.reduce((s, i) => s + invoiceTotals(i.items, i.taxRate, i.withholdingRate).subtotalCents, 0);
  const paidCents = active.reduce((s, i) => s + i.payments.reduce((p, x) => p + x.amountCents, 0), 0);
  const toInvoiceCents =
    matter.billingType === "tarifa_fija" ? Math.max(0, (matter.fixedFeeCents ?? 0) - invoicedSubtotal) : pending.cents;

  const base = `/expedientes/${id}`;
  const conflicts = matter.opposingParty ? await findConflicts(user, { as: "opposing", opposingParty: matter.opposingParty, excludeMatterId: id, ownClientId: matter.clientId }) : [];
  return (
    <>
      {matter.visibility !== "abierto" && (
        <ReadBeacon key={tab} matterId={id} kind="ficha" detail={`${matter.number} · ${TABS.find(([t]) => t === tab)?.[1]}`} />
      )}
      <TrackRecent matter={{ id, number: matter.number, title: matter.title }} />
      <ConflictAlert conflicts={conflicts} />
      <PageHeader
        title={matter.title}
        subtitle={
          <>
            <span className="mr-2 inline-flex align-middle">
              <MoreMenu
                align="left"
                label={`Estado: ${matterStatusLabels[matter.status]}. Cambiar estado`}
                triggerClassName="touch-44 inline-flex items-center gap-1 rounded-full py-0.5 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-brand-500"
                trigger={
                  <>
                    <Badge kind="matter" value={matter.status} label={matterStatusLabels[matter.status]} />
                    <span aria-hidden="true" className="text-xs text-ink-500">▾</span>
                  </>
                }
              >
                <form action={changeStatusAction.bind(null, id)}>
                  <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-ink-500">Cambiar estado a…</p>
                  {entries(matterStatusLabels).map(([value, label]) =>
                    // Cerrar o archivar pasa por la lista de control, salvo si ya está cerrado (cambiar entre cerrado y archivado).
                    (value === "cerrado" || value === "archivado") && matter.status !== "cerrado" && matter.status !== "archivado" ? (
                      <Link key={value} href={`${base}/cerrar`} className="btn-ghost btn-sm">
                        {label}…
                      </Link>
                    ) : (
                      <button key={value} name="status" value={value} disabled={value === matter.status} className="btn-ghost btn-sm">
                        {label}
                        {value === matter.status && <span className="ml-auto text-ink-400">actual</span>}
                      </button>
                    ),
                  )}
                </form>
              </MoreMenu>
            </span>
            {matter.number} · <Link className="link" href={`/clientes/${client.id}`}>{client.name}</Link> · {areaLabels[matter.area]}
            {matter.visibility === "restringido" && <span className="badge-amber ml-2">Restringido</span>}
            {matter.visibility === "confidencial" && <span className="badge-red ml-2">Confidencial</span>}
          </>
        }
        actions={
          <>
            <StartTimer user={user} matterId={id} />
            {can(user, "videocitas.usar") && (
              <Link href={`${base}/video`} className="btn-secondary" data-testid="cita-video">
                Cita en video
              </Link>
            )}
            <Link href={`${base}/editar`} className="btn-secondary">
              Editar
            </Link>
            <MoreMenu label="Más acciones del expediente">
              <Link href={`/herramientas?h=${toolForArea(matter.area).id}&expediente=${id}`} className="btn-ghost btn-sm" title={`Abre «${toolForArea(matter.area).title}» con este expediente elegido`} data-testid="calcular-expediente">
                Calcular
              </Link>
              <Link href={`${base}/mensaje`} className="btn-ghost btn-sm" data-testid="mensaje-cliente">
                Mensaje al cliente
              </Link>
              {can(user, "clientes.gestionar") && (
                <Link href={`${base}/firmas`} className="btn-ghost btn-sm" data-testid="firmas-cliente">
                  Firmas del cliente
                </Link>
              )}
              {matter.portalShared && (
                <Link href={`${base}/mensajes`} className="btn-ghost btn-sm" data-testid="mensajes-portal">
                  Mensajes del portal
                </Link>
              )}
              {matter.status !== "cerrado" && matter.status !== "archivado" && (
                <Link href={`${base}/cerrar`} className="btn-ghost btn-sm" data-testid="cerrar-expediente">
                  Cerrar expediente…
                </Link>
              )}
              <a href={`/api/expedientes/${id}/exportar`} className="btn-ghost btn-sm" data-testid="exportar-expediente">
                Descargar expediente (ZIP)
              </a>
              {can(user, "expedientes.borrar") && (
                <form action={deleteMatterAction.bind(null, id)}>
                  <ConfirmButton
                    className="btn-ghost btn-sm text-red-700"
                    message="¿Eliminar el expediente con sus notas, horas, eventos y documentos? No se puede deshacer."
                  >
                    Eliminar expediente
                  </ConfirmButton>
                </form>
              )}
            </MoreMenu>
          </>
        }
      />

      {sp.cerrado && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Expediente {matterStatusLabels[matter.status].toLowerCase()}. La carta y el resumen del cierre quedaron en las notas.
        </p>
      )}
      {(matter.status === "cerrado" || matter.status === "archivado") && (
        <FeedbackCard matterId={matter.id} view={await loadMatterFeedback(matter.id)} canRequest={can(user, "clientes.gestionar")} />
      )}
      {sp.generado && tab === "documentos" && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Documento generado y guardado en este expediente.{" "}
          <Link className="link" href={`/api/documentos/${Number(sp.generado)}`}>
            Descargarlo
          </Link>
        </p>
      )}
      {sp.plantilla && Number(sp.plantilla) > 0 && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Se crearon {Number(sp.plantilla)} pasos de la plantilla en el control de plazos.
        </p>
      )}
      {sp.serie !== undefined && /^\d+t?$/.test(sp.serie) && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="serie-creada">
          Se crearon {parseInt(sp.serie, 10)} eventos que se repiten.{sp.serie.endsWith("t") ? " Se limitó al máximo de 60 eventos o 3 años." : ""} Para borrar toda la serie, usa «Borrar este y los siguientes» en el primero.
        </p>
      )}
      {sp.notificacion !== undefined && /^\d+$/.test(sp.notificacion) && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="notificacion-guardada">
          Notificación registrada.{" "}
          {Number(sp.notificacion) === 0 ? "No se agregó ningún plazo." : Number(sp.notificacion) === 1 ? "Se agregó 1 plazo a Control de plazos." : `Se agregaron ${Number(sp.notificacion)} plazos a Control de plazos.`}
        </p>
      )}
      {sp.error === "last_holder" && (
        <p role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No se puede quitar a la última persona activa con acceso a un expediente confidencial: nadie podría gestionarlo. Añade antes a otra persona.
        </p>
      )}
      {sp.error === "has_invoices" && (
        <p role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No se puede eliminar un expediente con facturas asociadas. Archívalo en su lugar.
        </p>
      )}

      <MatterStrip matterId={id} stage={matter.stage} responsible={row.responsible} canEditStage />

      <div className="mb-4">
        <TagBar
          tags={matterTagList}
          options={tagOptions}
          add={addMatterTagAction.bind(null, id)}
          remove={removeMatterTagAction.bind(null, id)}
          label={`el expediente ${matter.number}`}
        />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Stat
          color="pino"
          label="Pendiente de facturar"
          value={formatMoney(toInvoiceCents)}
          hint={matter.billingType === "tarifa_fija" ? "Honorarios fijos aún no facturados" : `${formatDuration(pending.minutes)} facturables`}
        />
        {seesBilling && (
          <>
            <Stat color="azul" label="Facturado (total a pagar)" value={formatMoney(invoicedCents)} hint={`${active.length} ${active.length === 1 ? "factura" : "facturas"}`} />
            <Stat
              color={invoicedCents - paidCents > 0 ? "ciruela" : "violeta"}
              label="Pendiente de cobro"
              value={formatMoney(Math.max(0, invoicedCents - paidCents))}
              tone={invoicedCents - paidCents > 0 ? "warn" : "default"}
              hint={`Cobrado: ${formatMoney(paidCents)}`}
              className="col-span-2 lg:col-span-1"
            />
          </>
        )}
      </div>

      <MatterTabs
        base={base}
        active={tab}
        tabs={TABS.filter(([key]) => (key !== "facturas" && key !== "cobro") || seesBilling).map(([key, label]) => ({
          key,
          label,
          icon: TAB_META[key].icon,
          group: TAB_META[key].group,
          count: tabCounts[key as keyof typeof tabCounts],
          alert: key === "agenda" && tabCounts.overdue > 0,
          secondary: key === "normativa" || key === "registros" || key === "acceso",
        }))}
      />

      {tab === "resumen" && (
        <section className="card card-pad">
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Item label="Cliente" value={<Link className="link" href={`/clientes/${client.id}`}>{client.name}</Link>} />
            {client.phone && <Item label="Contactar al cliente" value={<ContactButtons phone={client.phone} name={client.name} />} />}
            <Item label="Abogado responsable" value={row.responsible} />
            <Item label="Apertura" value={formatDate(matter.openedAt)} />
            <Item label="Cierre" value={matter.closedAt ? formatDate(matter.closedAt) : null} />
            <Item label="Juzgado o tribunal" value={matter.court} />
            <Item label="Nº de procedimiento" value={matter.courtCaseNumber} />
            <Item label="Parte contraria" value={matter.opposingParty} />
            <Item
              label="Honorarios"
              value={`${billingTypeLabels[matter.billingType]}${matter.billingType === "tarifa_fija" && matter.fixedFeeCents ? ` · ${formatMoney(matter.fixedFeeCents)}` : ""}${matter.billingType === "por_horas" && matter.hourlyRateCents ? ` · ${formatMoney(matter.hourlyRateCents)}/h` : ""}`}
            />
          </dl>
          {matter.description && (
            <>
              <h2 className="label mt-6">Descripción</h2>
              <p className="whitespace-pre-wrap text-sm text-ink-700">{matter.description}</p>
            </>
          )}
          <details className="mt-6 border-t border-ink-100 pt-4" data-testid="datos-caso" open={!!(matter.workStartedOn || matter.monthlySalaryCents || matter.alimonyCents)}>
            <summary className="cursor-pointer font-medium text-ink-800">Datos para los cálculos</summary>
            <p className="mt-1 text-sm text-ink-500">Opcionales. Las calculadoras que abras desde este expediente se rellenan con ellos.</p>
            <ActionForm action={saveCaseDataAction.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Fecha de ingreso (laboral)">
                <input className="input" type="date" name="ingreso" defaultValue={matter.workStartedOn ?? ""} />
              </Field>
              <Field label="Fecha de salida (laboral)">
                <input className="input" type="date" name="salida" defaultValue={matter.workEndedOn ?? ""} />
              </Field>
              <Field label="Salario mensual (₡)">
                <input className="input" name="salario" inputMode="decimal" defaultValue={matter.monthlySalaryCents != null ? String(matter.monthlySalaryCents / 100) : ""} />
              </Field>
              <Field label="Cuota de pensión (₡)">
                <input className="input" name="cuota" inputMode="decimal" defaultValue={matter.alimonyCents != null ? String(matter.alimonyCents / 100) : ""} />
              </Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <SubmitButton>Guardar datos</SubmitButton>
              </div>
            </ActionForm>
          </details>
        </section>
      )}

      {tab === "historial" && <TimelineTab matterId={id} base={base} kind={sp.tipo ?? null} seesBilling={seesBilling} />}

      {tab === "notas" && <NotesTab matterId={id} userId={user.id} canDeleteAll={can(user, "notas.borrar_todas")} people={await mentionableUsers(matter, user.id)} />}

      {tab === "escritos" && <WritingsTab matterId={id} justCreated={sp.nuevo === "1"} />}

      {tab === "documentos" && <DocumentsTab matterId={id} user={user} portalShared={matter.portalShared} canShare={can(user, "clientes.gestionar_todos") || (can(user, "clientes.gestionar") && client.createdById === user.id)} clientId={client.id} area={matter.area} matterTitle={matter.title} clientName={client.name} />}

      {tab === "normativa" && <CitationsPanel matterId={id} />}

      {tab === "registros" && <RegistryPanel target={{ matterId: id }} defaultReference="" defaultKind="finca" userId={user.id} />}

      {tab === "horas" && <HoursTab matterId={id} user={user} matterRate={overrideRate({ matterBillingType: matter.billingType, matterRateCents: matter.hourlyRateCents, clientRateCents: client.hourlyRateCents })} />}

      {tab === "agenda" && <AgendaTab matterId={id} base={base} />}

      {tab === "acceso" && <AccessTab matter={matter} responsibleName={row.responsible} canManage={canManage} />}

      {tab === "cobro" && seesBilling && <BillingTab matter={matter} canEmit={can(user, "facturacion.emitir")} canCollect={can(user, "facturacion.cobros")} defaultRateCents={user.hourlyRateCents} clientRateCents={client.hourlyRateCents} />}

      {tab === "facturas" && seesBilling && (
        <section tabIndex={0} className="card overflow-x-auto">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3">
            <h2 className="font-serif text-lg font-semibold">Facturas del expediente</h2>
            {can(user, "facturacion.emitir") && (
              <Link href={`/facturas/nueva?expediente=${id}`} className="btn-primary btn-sm">
                <Icon name="mas" className="h-4 w-4" />Nueva factura
              </Link>
            )}
          </div>
          {matterInvoices.length === 0 ? (
            <EmptyState title="Sin facturas" />
          ) : (
            <table className="table">
              <tbody>
                {matterInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <Link className="link" href={`/facturas/${inv.id}`}>
                        {inv.number ?? `Borrador #${inv.id}`}
                      </Link>
                    </td>
                    <td>{formatDate(inv.issueDate)}</td>
                    <td>
                      <Badge kind="invoice" value={inv.status} label={invoiceStatusLabels[inv.status]} />
                    </td>
                    <td className="text-right tabular-nums">{formatMoney(invoiceTotals(inv.items, inv.taxRate, inv.withholdingRate).totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="text-ink-800">{value || "—"}</dd>
    </div>
  );
}

async function NotesTab({ matterId, userId, canDeleteAll, people }: { matterId: number; userId: number; canDeleteAll: boolean; people: { id: number; name: string }[] }) {
  const notes = await db
    .select({ id: matterNotes.id, body: matterNotes.body, createdAt: matterNotes.createdAt, authorId: matterNotes.authorId, author: users.name })
    .from(matterNotes)
    .leftJoin(users, eq(users.id, matterNotes.authorId))
    .where(eq(matterNotes.matterId, matterId))
    .orderBy(desc(matterNotes.createdAt));

  return (
    <div className="space-y-4">
      <ActionForm action={addNoteAction.bind(null, matterId)} resetOnSuccess className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="label" htmlFor="note-body">
            Nueva nota
          </label>
          <DictationButton targetId="note-body" />
        </div>
        <textarea id="note-body" name="body" className="input min-h-24" required maxLength={10000} />
        {people.length > 0 && (
          <fieldset className="mt-3">
            <legend className="text-sm font-medium text-ink-700">Avisar a (les aparece en su panel)</legend>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
              {people.map((p) => (
                <label key={p.id} className="flex items-center gap-1.5 text-sm text-ink-800">
                  <input type="checkbox" name="notify" value={p.id} /> @{p.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="mt-3 flex justify-end">
          <SubmitButton pendingText="Añadiendo…">Añadir nota</SubmitButton>
        </div>
      </ActionForm>
      <div className="card">
        {notes.length === 0 ? (
          (
            <EmptyState title="Sin notas">Anota aquí lo que pasó en una llamada o reunión; queda con fecha y autor, y puedes mencionar a un compañero con @.</EmptyState>
          )
        ) : (
          <ul className="divide-y divide-ink-100">
            {notes.map((n) => (
              <li key={n.id} className="px-5 py-4">
                <div className="mb-1 flex items-center justify-between text-xs text-ink-500">
                  <span>
                    <strong className="text-ink-700">{n.author ?? "Usuario eliminado"}</strong> · {formatDateTime(n.createdAt)}
                  </span>
                  {(canDeleteAll || n.authorId === userId) && (
                    <form action={deleteNoteAction.bind(null, n.id, matterId)}>
                      <ConfirmButton message="¿Eliminar esta nota?" className="btn-ghost btn-sm text-red-700">
                        Borrar
                      </ConfirmButton>
                    </form>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-sm text-ink-800">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

async function DocumentsTab({ matterId, user, portalShared, canShare, clientId, area, matterTitle, clientName }: { matterId: number; user: Awaited<ReturnType<typeof requireUser>>; portalShared: boolean; canShare: boolean; clientId: number; area: string; matterTitle: string; clientName: string }) {
  const rows = await db
    .select({
      id: documents.id,
      name: documents.name,
      category: documents.category,
      sizeBytes: documents.sizeBytes,
      createdAt: documents.createdAt,
      uploader: users.name,
      matterId: documents.matterId,
      matterNumber: matters.number,
      portalShared: documents.portalShared,
    })
    .from(documents)
    .innerJoin(matters, eq(matters.id, documents.matterId))
    .leftJoin(users, eq(users.id, documents.uploadedById))
    .where(eq(documents.matterId, matterId))
    .orderBy(desc(documents.createdAt));
  const [docTagOptions, docTags] = await Promise.all([allTags(), tagsForDocuments(rows.map((r) => r.id))]);
  const rowsTagged = rows.map((r) => ({ ...r, tags: docTags.get(r.id) ?? [] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Link href={`/expedientes/${matterId}/escanear`} className="btn-secondary btn-sm" data-testid="escanear">
          Fotografiar documento
        </Link>
        <Link href={`/expedientes/${matterId}/contestar`} className="btn-secondary btn-sm">
          Analizar una demanda recibida
        </Link>
        <Link href={`/expedientes/${matterId}/plantilla-word`} className="btn-secondary btn-sm">
          Generar desde plantilla Word
        </Link>
      </div>
      <UploadForm matterId={matterId} />
      <div className="card">
        <DocumentsTable rows={rowsTagged} user={user} showMatter={false} tagOptions={docTagOptions} />
      </div>
      {canShare && <DocumentRequestsSection matterId={matterId} area={area} matterTitle={matterTitle} clientName={clientName} clientId={clientId} portalShared={portalShared} />}
      {canShare && rows.length > 0 && (
        <section className="card" id="portal-docs">
          <div className="border-b border-ink-100 px-5 py-3">
            <h2 className="font-serif text-lg font-semibold">Compartir con el cliente</h2>
            <p className="text-xs text-ink-500">
              {portalShared ? "Este expediente se ve en el portal del cliente: elige qué documentos puede descargar." : "Este expediente no está compartido en el portal: aunque marques documentos, el cliente no los verá hasta que lo compartas desde su ficha."}{" "}
              <Link className="link" href={`/clientes/${clientId}#portal`}>
                Portal del cliente
              </Link>
            </p>
          </div>
          <ul className="divide-y divide-ink-100">
            {rows.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-2 text-sm">
                <span className="min-w-0 truncate">{d.name}</span>
                <form action={toggleDocumentPortalAction.bind(null, d.id, matterId)}>
                  <button className={d.portalShared ? "btn-secondary btn-sm" : "btn-ghost btn-sm"}>{d.portalShared ? "Compartido · dejar de compartir" : "Compartir"}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

async function HoursTab({ matterId, user, matterRate }: { matterId: number; user: Awaited<ReturnType<typeof requireUser>>; matterRate: number | null }) {
  const rows = await db
    .select({
      id: timeEntries.id,
      workedOn: timeEntries.workedOn,
      minutes: timeEntries.minutes,
      description: timeEntries.description,
      rateCents: timeEntries.rateCents,
      billable: timeEntries.billable,
      invoiceId: timeEntries.invoiceId,
      userId: timeEntries.userId,
      userName: users.name,
      matterId: timeEntries.matterId,
      matterNumber: matters.number,
    })
    .from(timeEntries)
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .innerJoin(matters, eq(matters.id, timeEntries.matterId))
    .where(eq(timeEntries.matterId, matterId))
    .orderBy(desc(timeEntries.workedOn), desc(timeEntries.id));

  const pendingRows = rows.filter((r) => r.billable && !r.invoiceId);
  const pendingMinutes = pendingRows.reduce((n, r) => n + r.minutes, 0);
  const pendingCents = pendingRows.reduce((n, r) => n + Math.round((r.minutes * r.rateCents) / 60), 0);

  return (
    <div className="space-y-4">
      {pendingRows.length > 0 && can(user, "facturacion.ver") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-5 py-3 dark:border-brand-500/30 dark:bg-brand-500/10" data-testid="facturar-pendiente">
          <p className="text-sm">
            <strong>{formatDuration(pendingMinutes)}</strong> sin facturar ({pendingRows.length} {pendingRows.length === 1 ? "registro" : "registros"}) · <strong className="tabular-nums">{formatMoney(pendingCents)}</strong> antes de impuestos
          </p>
          <Link href={`/facturas/nueva?expediente=${matterId}`} className="btn-primary btn-sm">
            Facturar lo pendiente
          </Link>
        </div>
      )}
      <TimeEntryForm matterId={matterId} defaultRateCents={matterRate ?? user.hourlyRateCents} />
      <div className="card">
        <TimeEntriesTable rows={rows} user={user} showMatter={false} returnTo={`/expedientes/${matterId}?tab=horas`} />
      </div>
    </div>
  );
}

async function AgendaTab({ matterId, base }: { matterId: number; base: string }) {
  const rows = await db
    .select(eventSelect)
    .from(events)
    .leftJoin(matters, eq(matters.id, events.matterId))
    .leftJoin(users, eq(users.id, events.assignedId))
    .where(eq(events.matterId, matterId))
    .orderBy(asc(events.completed), asc(events.startsAt));

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-5 py-3">
        <h2 className="font-serif text-lg font-semibold">Plazos y eventos</h2>
        <div className="flex flex-wrap gap-2">
          <Link href={`${base}/notificacion`} className="btn-primary btn-sm" data-testid="llego-notificacion">
            Llegó una notificación
          </Link>
          <Link href={`/tareas?expediente=${matterId}`} className="btn-secondary btn-sm">
            Tablero de tareas
          </Link>
          <Link href={`/herramientas?h=plazo&expediente=${matterId}`} className="btn-secondary btn-sm" data-testid="calcular-plazo">
            Calcular un plazo
          </Link>
          <Link href={`${base}/plantilla`} className="btn-secondary btn-sm">
            Aplicar plantilla de proceso
          </Link>
          <Link
            href={`/agenda/nuevo?expediente=${matterId}&returnTo=${encodeURIComponent(`${base}?tab=agenda`)}`}
            className="btn-primary btn-sm"
          >
            Añadir
          </Link>
        </div>
      </div>
      <EventsList rows={rows} returnTo={`${base}?tab=agenda`} showMatter={false} empty="Este expediente no tiene eventos ni plazos" />
    </section>
  );
}

async function AccessTab({
  matter,
  responsibleName,
  canManage,
}: {
  matter: typeof matters.$inferSelect;
  responsibleName: string | null;
  canManage: boolean;
}) {
  const addedBy = alias(users, "added_by");
  const [members, addable, log, reads] = await Promise.all([
    db
      .select({ userId: matterMembers.userId, name: users.name, roleName: roles.name, createdAt: matterMembers.createdAt, addedBy: addedBy.name })
      .from(matterMembers)
      .innerJoin(users, eq(users.id, matterMembers.userId))
      .innerJoin(roles, eq(roles.id, users.roleId))
      .leftJoin(addedBy, eq(addedBy.id, matterMembers.addedById))
      .where(eq(matterMembers.matterId, matter.id))
      .orderBy(asc(users.name)),
    canManage ? listAddableUsers(matter.id, matter.responsibleId) : Promise.resolve([]),
    canManage
      ? db
          .select({ id: matterAccessLog.id, detail: matterAccessLog.detail, createdAt: matterAccessLog.createdAt, actor: users.name })
          .from(matterAccessLog)
          .leftJoin(users, eq(users.id, matterAccessLog.actorId))
          .where(eq(matterAccessLog.matterId, matter.id))
          .orderBy(desc(matterAccessLog.createdAt), desc(matterAccessLog.id))
          .limit(30)
      : Promise.resolve([]),
    canManage && matter.visibility !== "abierto"
      ? db
          .select({ id: readAudit.id, kind: readAudit.kind, detail: readAudit.detail, createdAt: readAudit.createdAt, who: users.name })
          .from(readAudit)
          .leftJoin(users, eq(users.id, readAudit.userId))
          .where(eq(readAudit.matterId, matter.id))
          .orderBy(desc(readAudit.createdAt), desc(readAudit.id))
          .limit(50)
      : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <section className="card card-pad">
        <h2 className="mb-1 font-serif text-lg font-semibold">Visibilidad</h2>
        <p className="mb-4 text-sm text-ink-600">
          {matter.visibility === "confidencial"
            ? "Confidencial: solo lo ven el responsable y los miembros de la lista. Ni siquiera los administradores, salvo que sean responsable o miembros. El resto del equipo no sabe que existe."
            : matter.visibility === "restringido"
              ? "Restringido: solo lo ven el responsable, los miembros de la lista y los administradores. El resto del equipo ni siquiera sabe que existe."
              : "Abierto: lo ve todo el equipo. Los miembros de la lista solo se tienen en cuenta si lo restringes."}
        </p>
        {canManage ? (
          <ActionForm action={setVisibilityAction.bind(null, matter.id)}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Visibilidad" className="w-80">
                <select className="input" name="visibility" defaultValue={matter.visibility}>
                  <option value="abierto">Abierto (todo el equipo)</option>
                  <option value="restringido">Restringido (miembros y administradores)</option>
                  <option value="confidencial">Confidencial (ni los administradores)</option>
                </select>
              </Field>
              <SubmitButton>Guardar</SubmitButton>
            </div>
            <p className="hint mt-2">
              Al restringirlo, quien no sea miembro dejará de verlo y los eventos pendientes que tuviera asignados pasarán al responsable. Para hacerlo confidencial hace falta un responsable activo y que tú seas responsable o miembro (los administradores deben añadirse antes como miembro).
            </p>
          </ActionForm>
        ) : (
          <p className="text-sm text-ink-500">Solo los administradores y el responsable pueden cambiarla.</p>
        )}
      </section>

      <section className="card">
        <h2 className="border-b border-ink-100 px-5 py-3 font-serif text-lg font-semibold">Quién tiene acceso</h2>
        <ul className="divide-y divide-ink-100 text-sm">
          <li className="flex items-center justify-between px-5 py-3">
            <span>
              <strong className="text-ink-900">{responsibleName ?? "Sin responsable"}</strong>
              <span className="ml-2 text-ink-500">Responsable</span>
            </span>
          </li>
          <li className="px-5 py-3 text-ink-600">
            {matter.visibility === "confidencial"
              ? "Los administradores NO tienen acceso por su rol: solo si figuran como responsable o miembros."
              : "Los administradores siempre tienen acceso."}
          </li>
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-3 px-5 py-3">
              <span>
                <strong className="text-ink-900">{m.name}</strong>
                <span className="ml-2 text-ink-500">
                  {m.roleName} · miembro desde {formatDate(m.createdAt)}
                  {m.addedBy && ` · añadido/a por ${m.addedBy}`}
                </span>
              </span>
              {canManage && (
                <form action={removeMemberAction.bind(null, matter.id, m.userId)}>
                  <ConfirmButton message={`¿Quitar a ${m.name} del expediente?`} className="btn-ghost btn-sm text-red-700">
                    Quitar
                  </ConfirmButton>
                </form>
              )}
            </li>
          ))}
          {members.length === 0 && <li className="px-5 py-3 text-ink-500">No hay miembros añadidos.</li>}
        </ul>
        {canManage && (
          <ActionForm action={addMemberAction.bind(null, matter.id)} resetOnSuccess>
            <div className="flex flex-wrap items-end gap-3 border-t border-ink-100 px-5 py-4">
              <Field label="Añadir miembro" className="w-72">
                <select className="input" name="userId" defaultValue="" required>
                  <option value="" disabled>
                    Selecciona una persona…
                  </option>
                  {addable.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.roleName})
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton>Añadir</SubmitButton>
            </div>
          </ActionForm>
        )}
      </section>

      {canManage && (
        <section tabIndex={0} className="card overflow-x-auto">
          <h2 className="border-b border-ink-100 px-5 py-3 font-serif text-lg font-semibold">Historial de cambios de acceso</h2>
          {log.length === 0 ? (
            <EmptyState title="Sin cambios registrados" />
          ) : (
            <table className="table">
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                    <td>{l.detail}</td>
                    <td className="text-ink-500">{l.actor ?? "Usuario eliminado"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {canManage && matter.visibility !== "abierto" && (
        <section tabIndex={0} className="card overflow-x-auto">
          <h2 className="border-b border-ink-100 px-5 py-3 font-serif text-lg font-semibold">Lecturas recientes (últimas 50)</h2>
          {reads.length === 0 ? (
            <EmptyState title="Aún no se ha registrado ninguna lectura">Se registran las aperturas de la ficha y las descargas de documentos.</EmptyState>
          ) : (
            <table className="table">
              <tbody>
                {reads.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td>{r.who ?? "Usuario eliminado"}</td>
                    <td className="text-ink-700">
                      {READ_VERBS[r.kind]} {r.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
            Un mismo acceso repetido en menos de 10 minutos se anota una sola vez. Las lecturas se conservan indefinidamente.
          </p>
        </section>
      )}
    </div>
  );
}

async function WritingsTab({ matterId, justCreated }: { matterId: number; justCreated: boolean }) {
  const rows = await listMatterWritings(matterId);
  return (
    <div className="space-y-4">
      {justCreated && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-5 py-4">
          <div>
            <p className="font-medium text-brand-900">Expediente creado.</p>
            <p className="text-sm text-brand-800">Anota su primer plazo para que no se pase, o genera un escrito: los datos del cliente y del expediente se rellenan solos.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/agenda/nuevo?expediente=${matterId}&returnTo=${encodeURIComponent(`/expedientes/${matterId}?tab=agenda`)}`}
              className="btn-primary"
              data-testid="primer-plazo"
            >
              Añadir el primer plazo
            </Link>
            <Link href={`/formularios?expediente=${matterId}`} className="btn-secondary">
              Generar escrito
            </Link>
          </div>
        </div>
      )}
      <section className="card">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3">
          <h2 className="font-serif text-lg font-semibold">Escritos del expediente</h2>
          <div className="flex flex-wrap gap-2">
            <Link href={`/expedientes/${matterId}/contestar`} className="btn-secondary btn-sm">
              Contestar una demanda
            </Link>
            <Link href={`/formularios?expediente=${matterId}`} className="btn-primary btn-sm">
              Generar escrito
            </Link>
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="Aún no hay escritos">Genera uno desde los formularios: demanda, contestación, recursos…</EmptyState>
        ) : (
          <ul className="divide-y divide-ink-100">
            {rows.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <Link href={`/escritos/${w.id}`} className="link">
                    {w.title}
                  </Link>
                  <p className="text-xs text-ink-500">
                    {w.kind === "escritura" ? "Escritura notarial" : "Escrito"} · {w.author ?? "—"} · {formatDateTime(w.updatedAt)}
                  </p>
                </div>
                <span className="flex gap-1">
                  <Link href={`/escritos/${w.id}/editar`} className="btn-ghost btn-sm">
                    Corregir
                  </Link>
                  <a href={`/api/escritos/${w.id}/doc`} className="btn-ghost btn-sm">
                    Word
                  </a>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
