import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { customTemplates } from "@/lib/message-templates";
import { TEMPLATES } from "@/lib/message-templates-core";
import { TemplateEditor } from "./template-editor";

export const metadata: Metadata = { title: "Mensajes" };

export default async function MessagesPage() {
  await requirePermission("plantillas.gestionar");
  const custom = await customTemplates();
  return (
    <div>
      <PageHeader title="Mensajes del despacho" subtitle="Cambia el texto de los mensajes que la app arma para WhatsApp y correo. Los campos entre llaves, como {nombre}, se llenan solos con los datos de cada caso." />
      <div className="space-y-4">
        {TEMPLATES.map((d) => (
          <TemplateEditor key={d.key} def={d} custom={custom[d.key] ?? null} />
        ))}
      </div>
    </div>
  );
}
