import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { ReconcileForm } from "./reconcile-form";

export const metadata: Metadata = { title: "Conciliar cobros" };

export default async function ReconcilePage() {
  await requirePermission("facturacion.cobros");
  return (
    <>
      <PageHeader
        title="Conciliar cobros"
        subtitle="Sube el estado de cuenta del banco (CSV) y la app propone a qué factura corresponde cada depósito."
        actions={
          <Link href="/facturas" className="btn-secondary">
            Volver a facturas
          </Link>
        }
      />
      <ReconcileForm />
    </>
  );
}
