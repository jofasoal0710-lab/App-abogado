import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, gte } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, events } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { buildClientMessage, firstName, whatsappLink } from "@/lib/client-message";
import { config } from "@/lib/config";
import { formatDateTime } from "@/lib/dates";
import { HEARING_MODES } from "@/lib/hearings";
import { matterStatusLabels } from "@/lib/labels";
import { MessageEditor } from "./message-editor";
import { customMessage } from "@/lib/message-templates";

export const metadata: Metadata = { title: "Mensaje al cliente" };

export default async function ClientMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const matterId = Number((await params).id);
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
  return (
    <>
      <PageHeader
        title="Mensaje al cliente"
        subtitle={<>{matter.number} · {client?.name}</>}
        actions={<Link href={`/expedientes/${matterId}`} className="btn-secondary">← Volver al expediente</Link>}
      />
      <p className="mb-4 max-w-2xl text-sm text-ink-600">
        Texto listo para enviar por WhatsApp o correo con el estado del caso. Solo incluye el estado y la próxima audiencia; revísalo y ajústalo antes de enviarlo. La app no lo envía ni lo guarda.
      </p>
      <MessageEditor initial={text} phone={client?.phone ?? null} email={client?.email ?? null} subject={`Su caso ${matter.number}`} whatsappBase={whatsappLink(client?.phone, "").replace(/\?text=$/, "")} />
    </>
  );
}
