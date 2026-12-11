import { asc, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { CopyButton } from "@/components/copy-button";
import { Disclosure } from "@/components/disclosure";
import { db } from "@/db";
import { documentRequestItems, documentRequests } from "@/db/schema";
import { config } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { checklistFor, requestMessage } from "@/lib/document-requests";
import { closeDocumentRequestAction, createDocumentRequestAction } from "../../clientes/portal-actions";

/** Pedidos de documentos al cliente: crear uno (lista según la materia) y seguir lo que ya llegó. */
export async function DocumentRequestsSection({ matterId, area, matterTitle, clientName, clientId, portalShared }: { matterId: number; area: string; matterTitle: string; clientName: string; clientId: number; portalShared: boolean }) {
  const reqs = await db.select().from(documentRequests).where(eq(documentRequests.matterId, matterId)).orderBy(desc(documentRequests.createdAt));
  const items = reqs.length ? await db.select().from(documentRequestItems).where(inArray(documentRequestItems.requestId, reqs.map((r) => r.id))).orderBy(asc(documentRequestItems.position)) : [];
  const open = reqs.filter((r) => !r.closedAt);
  const suggestions = checklistFor(area);

  return (
    <section className="card" id="pedidos">
      <div className="border-b border-ink-100 px-5 py-3">
        <h2 className="font-serif text-lg font-semibold">Pedir documentos al cliente</h2>
        <p className="text-xs text-ink-600">
          El cliente los ve en su portal y los sube desde ahí; llegan a esta pestaña marcados como «Aportado por el cliente».
          {!portalShared && (
            <>
              {" "}
              <strong>Este expediente aún no está compartido en el portal</strong>: compártelo desde la{" "}
              <Link className="link" href={`/clientes/${clientId}#portal`}>
                ficha del cliente
              </Link>{" "}
              para que vea el pedido.
            </>
          )}
        </p>
      </div>

      {open.map((r) => {
        const its = items.filter((i) => i.requestId === r.id);
        const got = its.filter((i) => i.receivedAt).length;
        return (
          <div key={r.id} className="border-b border-ink-100 px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Pedido del {formatDate(r.createdAt)} · <span className={got === its.length ? "badge-green" : "badge-amber"}>{got} de {its.length} recibidos</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <CopyButton className="btn-secondary btn-sm" label="Copiar mensaje para el cliente" text={requestMessage({ clientName, matterTitle, items: its.filter((i) => !i.receivedAt).map((i) => i.label), firmName: config.firmName, note: r.message })} />
                <form action={closeDocumentRequestAction.bind(null, r.id, matterId)}>
                  <button className="btn-ghost btn-sm">Cerrar pedido</button>
                </form>
              </div>
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {its.map((i) => (
                <li key={i.id} className="flex flex-wrap items-baseline gap-x-2">
                  {i.receivedAt ? <span className="text-green-700 dark:text-green-400">✓</span> : <span className="text-ink-500">○</span>}
                  <span className={i.receivedAt ? "" : "text-ink-700"}>{i.label}</span>
                  {i.receivedAt && i.documentId && (
                    <Link className="link text-xs" href={`/documentos/${i.documentId}`}>
                      ver archivo (recibido el {formatDate(i.receivedAt)})
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Disclosure className="px-5 py-3" defaultOpen={open.length === 0} summaryClassName="cursor-pointer text-sm font-medium" summary={open.length ? "Hacer otro pedido" : "Nuevo pedido"}>
        <ActionForm action={createDocumentRequestAction.bind(null, matterId)} className="mt-3 space-y-3" resetOnSuccess>
          <fieldset>
            <legend className="label">Documentos habituales en esta materia</legend>
            <div className="grid gap-1 sm:grid-cols-2">
              {suggestions.map((s) => (
                <label key={s} className="flex items-start gap-2 py-1 text-sm">
                  <input type="checkbox" name="item" value={s} className="mt-0.5 h-4 w-4" />
                  <span>{s}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor={`extra-${matterId}`}>
              Otros documentos (uno por línea)
            </label>
            <textarea id={`extra-${matterId}`} name="extra" rows={3} className="input" placeholder="Ej.: Recibo de luz a su nombre" />
          </div>
          <div>
            <label className="label" htmlFor={`msg-${matterId}`}>
              Mensaje para el cliente (opcional)
            </label>
            <textarea id={`msg-${matterId}`} name="message" rows={2} className="input" maxLength={1000} placeholder="Ej.: Los necesitamos antes del viernes para presentar la demanda." />
          </div>
          <SubmitButton>Enviar pedido al portal</SubmitButton>
        </ActionForm>
      </Disclosure>
    </section>
  );
}
