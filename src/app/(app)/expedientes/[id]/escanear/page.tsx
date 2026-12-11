import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireMatterPage } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDate, todayISO } from "@/lib/dates";
import { saveScanAction } from "../../../documentos/scan-actions";
import { ScanForm } from "../../../documentos/scan-form";

export const metadata: Metadata = { title: "Fotografiar documento" };

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const matter = await requireMatterPage(user, id);
  return (
    <>
      <PageHeader
        title="Fotografiar documento"
        subtitle={`${matter.number} · ${matter.title}`}
        actions={<Link href={`/expedientes/${id}?tab=documentos`} className="btn-ghost">← Volver a documentos</Link>}
      />
      <p className="mb-4 max-w-2xl text-sm text-ink-600">
        Toma una foto de cada página, con buena luz y el papel sobre una superficie oscura. Puedes cambiar el orden o quitar páginas antes de guardar. Se guarda como un solo PDF en los documentos del expediente.
      </p>
      <div className="card p-5">
        <ScanForm action={saveScanAction.bind(null, id)} defaultName={`Escaneo ${formatDate(todayISO()).replace(/\//g, "-")}`} />
      </div>
    </>
  );
}
