import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Importar clientes" };

export default async function ImportClientsPage() {
  await requirePermission("clientes.gestionar");
  return (
    <>
      <PageHeader
        title="Importar clientes y expedientes"
        subtitle="Sube un Excel (.xlsx) o CSV con una fila por cliente. Antes de guardar verás qué se va a crear y qué filas tienen problemas."
        actions={
          <Link href="/clientes" className="btn-ghost">
            ← Volver a clientes
          </Link>
        }
      />
      <ImportWizard />
    </>
  );
}
