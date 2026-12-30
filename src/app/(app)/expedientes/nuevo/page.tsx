import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, users } from "@/db/schema";
import { clientAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { areaLabels } from "@/lib/labels";
import { createMatterAction } from "../actions";
import { guideData } from "@/lib/tariff";
import { MatterForm } from "../matter-form";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nuevo expediente" };

export default async function NewMatterPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; titulo?: string; area?: string; juzgado?: string; contraparte?: string }>;
}) {
  const user = await requireUser();
  const { cliente, titulo, area, juzgado, contraparte } = await searchParams;
  const [allClients, lawyers, guide] = await Promise.all([
    db.select({ id: clients.id, name: clients.name }).from(clients).where(clientAccessSql(user, clients.id)).orderBy(asc(clients.name)),
    db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
    guideData(),
  ]);

  return (
    <>
      <PageHeader title="Nuevo expediente" />
      <MatterForm
        action={createMatterAction}
        clients={allClients}
        lawyers={lawyers}
        defaultClientId={Number(cliente) || undefined}
        prefill={{ title: titulo?.slice(0, 250), area: area && area in areaLabels ? area : undefined, court: juzgado?.slice(0, 250), opposingParty: contraparte?.slice(0, 250) }}
        // Quien lleva expedientes (factura y no administra el equipo) aparece como responsable por defecto.
        defaultResponsibleId={can(user, "facturacion.emitir") && !can(user, "equipo.gestionar") ? user.id : undefined}
        cancelHref="/expedientes"
        services={guide.services}
        adjustBp={guide.adjustBp}
      />
    </>
  );
}
