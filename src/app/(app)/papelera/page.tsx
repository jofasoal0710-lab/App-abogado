import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { listTrash } from "@/lib/trash";
import { TRASH_DAYS } from "@/lib/trash-core";
import { RestoreButton } from "./restore-button";

export const metadata = { title: "Papelera" };

export default async function TrashPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const items = await listTrash(user);
  const all = can(user, "equipo.gestionar");
  return (
    <div>
      <PageHeader title="Papelera" subtitle={`Lo que se borró en los últimos ${TRASH_DAYS} días se puede recuperar aquí.${all ? " Como administras el equipo, ves lo que borró cualquiera." : " Ves lo que borraste tú."}`} />
      {sp.error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{sp.error}</p>}
      {items.length === 0 ? (
        <div className="card p-6 text-sm text-ink-600" data-testid="papelera-vacia">
          <p className="font-medium text-ink-900">La papelera está vacía.</p>
          <p className="mt-1">Cuando borres un plazo, una nota, un documento, un escrito, un cliente o unas horas, queda aquí {TRASH_DAYS} días. Justo después de borrar también aparece «Deshacer».</p>
        </div>
      ) : (
        <ul className="card divide-y divide-ink-100" data-testid="papelera-lista">
          {items.map((i) => (
            <li key={i.auditId} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm" data-testid="papelera-item">
              <div className="min-w-0">
                <p className="break-words font-medium text-ink-900">{i.label}</p>
                <p className="text-xs text-ink-600">
                  {i.kind} · borrado el {formatDate(i.deletedAt)}{all && i.byName ? ` por ${i.byName}` : ""} · se puede recuperar {i.daysLeft} {i.daysLeft === 1 ? "día" : "días"} más
                </p>
              </div>
              <RestoreButton auditId={i.auditId} label={i.label} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-500">Al recuperar un expediente vuelven sus notas, plazos, documentos, escritos, horas, gastos y fondos; no vuelven sus citas en video, pedidos de documentos ni menciones. Lo que dependía de lo recuperado (por ejemplo, las menciones de una nota) puede no volver.</p>
    </div>
  );
}
