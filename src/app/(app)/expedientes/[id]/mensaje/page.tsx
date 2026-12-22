import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, events, matterNotifications } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { buildClientMessage, buildWeeklySummary, firstName, whatsappLink } from "@/lib/client-message";
import { config } from "@/lib/config";
import { addDaysISO, formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { getNotificationKind } from "@/lib/notification-deadlines";
import { HEARING_MODES } from "@/lib/hearings";
import { matterStatusLabels } from "@/lib/labels";
import { MessageEditor } from "./message-editor";
import { customMessage } from "@/lib/message-templates";

export const metadata: Metadata = { title: "Mensaje al cliente" };

export default async function ClientMessagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const user = await requireUser();
  const matterId = Number((await params).id);
  const weekly = (await searchParams).tipo === "semanal";
  if (!Number.isInteger(matterId) || matterId <= 0) notFound();
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) notFound();
  const [client] = await db.select({ name: clients.name, phone: clients.phone, email: clients.email }).from(clients).where(eq(clients.id, matter.clientId)).limit(1);
  const [hearing] = await db
    .select({ startsAt: events.startsAt, location: events.location, mode: events.hearingMode })
    .from(events)
    .where(and(eq(events.matterId, matterId), eq(events.kind, "audiencia"), eq(events.completed, false), gte(events.startsAt, new Date())))
    .orderBy(asc(events.startsAt))
    .limit(1);
  const built = {
    clientName: client?.name ?? "",
    matterNumber: matter.number,
    matterTitle: matter.title,
    statusLabel: matterStatusLabels[matter.status],
    nextHearing: hearing ? { when: formatDateTime(hearing.startsAt), place: hearing.location, mode: hearing.mode ? (HEARING_MODES[hearing.mode as keyof typeof HEARING_MODES] ?? hearing.mode) : null } : null,
    portalShared: matter.portalShared,
    firmName: config.firmName,
    senderName: user.name,
  } satisfies Parameters<typeof buildClientMessage>[0];
  const nh = built.nextHearing;
  const text =
    (await customMessage("estado_caso", {
      nombre: firstName(built.clientName),
      asunto: built.matterTitle,
      expediente: built.matterNumber,
      estado: built.statusLabel.toLowerCase(),
      audiencia: nh ? `Próxima audiencia: ${nh.when}${[nh.mode, nh.place].filter(Boolean).length ? ` (${[nh.mode, nh.place].filter(Boolean).join(", ")})` : ""}. Le confirmaremos los detalles unos días antes.` : "Por ahora no hay audiencias programadas.",
      portal: built.portalShared ? "Puede ver el estado y los documentos compartidos en su portal de cliente, con el enlace que le enviamos." : "",
      abogada: built.senderName,
      despacho: built.firmName,
    })) ?? buildClientMessage(built);
  let finalText = text;
  if (weekly) {
    const today = todayISO();
    const weekAgo = new Date(`${addDaysISO(today, -7)}T00:00:00`);
    const now = new Date();
    const in14 = new Date(`${addDaysISO(today, 15)}T00:00:00`);
    const talk = (k: string) => (k === "audiencia" ? "Audiencia" : "Reunión");
    const cols = { kind: events.kind, startsAt: events.startsAt, location: events.location, hearingType: events.hearingType };
    const [past, next, notifs] = await Promise.all([
      db.select(cols).from(events).where(and(eq(events.matterId, matterId), eq(events.completed, true), gte(events.startsAt, weekAgo), lt(events.startsAt, now), sql`${events.kind} in ('audiencia','reunion')`)).orderBy(asc(events.startsAt)).limit(10),
      db.select(cols).from(events).where(and(eq(events.matterId, matterId), eq(events.completed, false), gte(events.startsAt, now), lt(events.startsAt, in14), sql`${events.kind} in ('audiencia','reunion')`)).orderBy(asc(events.startsAt)).limit(10),
      db.select({ kind: matterNotifications.kind, on: matterNotifications.notifiedOn }).from(matterNotifications).where(and(eq(matterNotifications.matterId, matterId), gte(matterNotifications.notifiedOn, addDaysISO(today, -7)))).orderBy(asc(matterNotifications.notifiedOn)).limit(10),
    ]);
    finalText = buildWeeklySummary({
      clientName: built.clientName,
      matterNumber: built.matterNumber,
      matterTitle: built.matterTitle,
      statusLabel: built.statusLabel,
      done: past.map((e) => ({ kind: e.hearingType ?? talk(e.kind), when: formatDateTime(e.startsAt) })),
      notifications: notifs.map((n) => ({ label: getNotificationKind(n.kind)?.label ?? "notificación", on: formatDate(n.on) })),
      upcoming: next.map((e) => ({ kind: e.hearingType ?? talk(e.kind), when: formatDateTime(e.startsAt), place: e.location })),
      portalShared: built.portalShared,
      firmName: built.firmName,
      senderName: built.senderName,
    });
  }
  return (
    <>
      <PageHeader
        title="Mensaje al cliente"
        subtitle={<>{matter.number} · {client?.name}</>}
        actions={<Link href={`/expedientes/${matterId}`} className="btn-secondary">← Volver al expediente</Link>}
      />
      <nav className="mb-3 flex gap-2" aria-label="Tipo de mensaje">
        <Link href={`/expedientes/${matterId}/mensaje`} className={weekly ? "btn-secondary btn-sm" : "btn-primary btn-sm"} aria-current={weekly ? undefined : "page"} data-testid="mensaje-estado">Estado del caso</Link>
        <Link href={`/expedientes/${matterId}/mensaje?tipo=semanal`} className={weekly ? "btn-primary btn-sm" : "btn-secondary btn-sm"} aria-current={weekly ? "page" : undefined} data-testid="mensaje-semanal">Resumen de la semana</Link>
      </nav>
      <p className="mb-4 max-w-2xl text-sm text-ink-600">
        {weekly
          ? "Lo que pasó en los últimos 7 días y lo que viene en los próximos 14: audiencias, reuniones y notificaciones del juzgado. No incluye notas internas ni plazos del despacho; revísalo y ajústalo antes de enviarlo. La app no lo envía ni lo guarda."
          : "Texto listo para enviar por WhatsApp o correo con el estado del caso. Solo incluye el estado y la próxima audiencia; revísalo y ajústalo antes de enviarlo. La app no lo envía ni lo guarda."}
      </p>
      <MessageEditor key={weekly ? "semanal" : "estado"} initial={finalText} phone={client?.phone ?? null} email={client?.email ?? null} subject={weekly ? `Resumen de la semana: caso ${matter.number}` : `Su caso ${matter.number}`} whatsappBase={whatsappLink(client?.phone, "").replace(/\?text=$/, "")} />
    </>
  );
}
