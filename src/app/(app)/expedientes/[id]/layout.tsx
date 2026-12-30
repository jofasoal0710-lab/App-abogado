import { ActionForm, SubmitButton } from "@/components/form";
import { Icon } from "@/components/icons";
import { ReadOnlyGuard } from "@/components/readonly-guard";
import { SupervisionBeacon } from "@/components/supervision-beacon";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { getWriteState } from "@/lib/matter-write";
import { requestAccessAction } from "../solicitudes-actions";

/**
 * Envuelve todas las pantallas de un expediente. Si es de otra persona y solo se puede ver, avisa arriba, apaga los formularios
 * y ofrece pedir acceso; si es administración entrando a un expediente ajeno, deja el aviso y el registro.
 */
export default async function MatterLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return children;
  const matter = await getAccessibleMatter(user, id);
  if (!matter) return children;
  const st = await getWriteState(user, matter);
  const owner = st.owner?.name ?? "otra persona";

  if (st.canWrite) {
    return (
      <>
        {st.supervisorOnOthers && (
          <>
            <p data-testid="aviso-supervision" className="mb-3 rounded-md border border-ink-200 bg-surface-muted px-3 py-2 text-sm text-ink-700">
              Estás en el expediente de <strong>{owner}</strong> como administración. Puedes modificarlo y queda registrado.
            </p>
            <SupervisionBeacon matterId={id} />
          </>
        )}
        {st.grantUntil !== undefined && (
          <p data-testid="aviso-permiso" className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            {st.grantUntil === null ? `${owner} te dejó editar este expediente hasta que lo retire.` : `${owner} te dejó editar este expediente hasta el ${formatDateTime(st.grantUntil)}.`}
          </p>
        )}
        {children}
      </>
    );
  }

  const r = st.request;
  const pending = r?.status === "pendiente";
  const note =
    r?.status === "rechazada" ? `${owner} rechazó tu último pedido.` : r?.status === "revocada" ? `${owner} retiró tu permiso de edición.` : r?.status === "aprobada" ? "Tu permiso de edición venció." : null;
  return (
    <>
      <section aria-labelledby="solo-lectura" data-keep data-testid="solo-lectura" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
        <h2 id="solo-lectura" className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="llave" className="h-4 w-4" />
          Solo lectura · este expediente lo lleva {owner}
        </h2>
        <p className="mt-1 text-sm">Puedes consultarlo, pero no modificarlo ni descargar nada. Para editar, pide acceso a {owner}: le llega un aviso y decide por cuánto tiempo.</p>
        {note && <p className="mt-1 text-sm font-medium">{note}</p>}
        {pending ? (
          <p data-testid="pedido-pendiente" className="mt-2 text-sm font-medium">Pediste acceso el {formatDateTime(r!.createdAt)}. Esperando la respuesta de {owner}.</p>
        ) : st.owner ? (
          <ActionForm action={requestAccessAction.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="label">Mensaje para {owner} (opcional)</span>
              <input className="input" name="message" maxLength={500} placeholder="Por ejemplo: voy a cubrir la audiencia del jueves" autoComplete="off" />
            </label>
            <SubmitButton className="btn-primary" pendingText="Enviando…" data-testid="pedir-acceso">
              Pedir acceso para editar
            </SubmitButton>
          </ActionForm>
        ) : null}
      </section>
      <ReadOnlyGuard>{children}</ReadOnlyGuard>
    </>
  );
}
