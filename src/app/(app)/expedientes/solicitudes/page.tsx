import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { GRANT_DURATIONS, grantIsActive } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { activeGrantsFor, myRequests, pendingRequestsFor } from "@/lib/matter-write";
import { decideRequestAction, revokeGrantAction } from "../solicitudes-actions";

export const metadata: Metadata = { title: "Pedidos de acceso" };

const STATUS: Record<string, string> = { pendiente: "Esperando respuesta", aprobada: "Aprobada", rechazada: "Rechazada", revocada: "Retirada" };

/** Bandeja de quien lleva expedientes: pedidos de otras personas para editarlos, permisos vigentes y los pedidos propios. */
export default async function AccessRequestsPage() {
  const user = await requireUser();
  const [pending, grants, mine] = await Promise.all([pendingRequestsFor(user), activeGrantsFor(user), myRequests(user.id)]);
  return (
    <>
      <PageHeader title="Pedidos de acceso" subtitle="Quien ve un expediente de otra persona lo hace en solo lectura. Aquí decides quién puede editar los tuyos." />
      <section aria-labelledby="h-pendientes" className="mb-6">
        <h2 id="h-pendientes" className="mb-2 font-serif text-lg font-semibold text-ink-900">Esperando tu respuesta</h2>
        {pending.length === 0 ? (
          <EmptyState title="Nada pendiente">Cuando alguien pida editar uno de tus expedientes lo verás aquí y en «Para atender hoy».</EmptyState>
        ) : (
          <ul className="space-y-3" data-testid="pedidos-pendientes">
            {pending.map((r) => (
              <li key={r.id} className="card card-pad">
                <p className="text-sm text-ink-900">
                  <strong>{r.requester}</strong> pide editar{" "}
                  <Link className="link" href={`/expedientes/${r.matterId}`}>{r.number}</Link> · {r.title}
                </p>
                <p className="mt-0.5 text-xs text-ink-600">Pedido el {formatDateTime(r.createdAt)}</p>
                {r.message && <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 text-sm text-ink-800">«{r.message}»</p>}
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <ActionForm action={decideRequestAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="aprobar" />
                    <label>
                      <span className="label">Si apruebas, por cuánto tiempo</span>
                      <select className="input" name="duration" defaultValue="24h">
                        {Object.entries(GRANT_DURATIONS).map(([k, v]) => (
                          <option key={k} value={k}>{v.label}</option>
                        ))}
                      </select>
                    </label>
                    <SubmitButton className="btn-primary" pendingText="Aprobando…" data-testid="aprobar">Aprobar</SubmitButton>
                  </ActionForm>
                  <ActionForm action={decideRequestAction}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="rechazar" />
                    <SubmitButton className="btn-secondary" pendingText="Rechazando…" data-testid="rechazar">Rechazar</SubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-vigentes" className="mb-6">
        <h2 id="h-vigentes" className="mb-2 font-serif text-lg font-semibold text-ink-900">Permisos vigentes</h2>
        {grants.length === 0 ? (
          <p className="text-sm text-ink-600">Nadie tiene permiso de edición sobre tus expedientes ahora.</p>
        ) : (
          <ul className="space-y-2" data-testid="permisos-vigentes">
            {grants.map((g) => (
              <li key={g.id} className="card card-pad flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-ink-900">
                  <strong>{g.requester}</strong> puede editar <Link className="link" href={`/expedientes/${g.matterId}`}>{g.number}</Link>{" "}
                  <span className="text-ink-600">· {g.expiresAt ? `hasta el ${formatDateTime(g.expiresAt)}` : "hasta que lo retires"}</span>
                </span>
                <ActionForm action={revokeGrantAction}>
                  <input type="hidden" name="id" value={g.id} />
                  <SubmitButton className="btn-secondary btn-sm" pendingText="Retirando…">Quitar permiso</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-mios">
        <h2 id="h-mios" className="mb-2 font-serif text-lg font-semibold text-ink-900">Mis pedidos</h2>
        {mine.length === 0 ? (
          <p className="text-sm text-ink-600">Todavía no has pedido acceso a ningún expediente.</p>
        ) : (
          <ul className="space-y-2" data-testid="mis-pedidos">
            {mine.map((r) => (
              <li key={r.id} className="card card-pad flex flex-wrap items-center justify-between gap-2 text-sm">
                <Link className="link" href={`/expedientes/${r.matterId}`}>{r.number}</Link>
                <span className="text-ink-700">
                  {STATUS[r.status] ?? r.status}
                  {r.status === "aprobada" && ` · ${r.expiresAt ? (grantIsActive(r) ? `hasta el ${formatDateTime(r.expiresAt)}` : "venció") : "sin vencimiento"}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
