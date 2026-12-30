import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClientAction } from "../actions";
import { ClientForm } from "../client-form";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ volver?: string; titulo?: string; area?: string; juzgado?: string; contraparte?: string }> }) {
  const user = await requireUser();
  const q = await searchParams;
  const back = q.volver === "expediente";
  return (
    <>
      <PageHeader title="Nuevo cliente" />
      <ClientForm action={createClientAction} canSetConfidential={can(user, "clientes.gestionar")} canSetRate={can(user, "facturacion.ver")} cancelHref={back ? "/expedientes/nuevo" : "/clientes"} carry={back ? { volver: "expediente", titulo: q.titulo ?? "", area: q.area ?? "", juzgado: q.juzgado ?? "", contraparte: q.contraparte ?? "" } : undefined} />
    </>
  );
}
