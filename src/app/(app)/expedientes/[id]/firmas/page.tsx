import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { documents, signatureRequests } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { viewKind } from "@/lib/doc-viewer";
import { can } from "@/lib/permissions";
import { signStatus } from "@/lib/signature-core";
import { revokeSignatureAction } from "./actions";
import { CreateSignatureForm } from "./create-form";

export const metadata: Metadata = { title: "Firmas del cliente" };
export const dynamic = "force-dynamic";

const BADGE = { firmada: "badge-green", pendiente: "badge-blue", caducada: "badge-gray", revocada: "badge-gray" } as const;

/** Pedir al cliente que firme desde su teléfono, y la constancia de lo firmado. */
export default async function SignaturesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const matter = await getAccessibleMatter(user, id);
  if (!matter) notFound();
  const canAsk = can(user, "clientes.gestionar");
  const docs = (await db.select({ id: documents.id, name: documents.name }).from(documents).where(eq(documents.matterId, id)).orderBy(desc(documents.createdAt)).limit(200)).filter((d) => {
    const k = viewKind(d.name);
    return k === "pdf" || k === "image";
  });
  const rows = await db.select().from(signatureRequests).where(eq(signatureRequests.matterId, id)).orderBy(desc(signatureRequests.createdAt));
  const now = new Date();
  return (
    <div>
      <PageHeader title="Firmas del cliente" subtitle={`${matter.number} · ${matter.title}`} actions={<Link href={`/expedientes/${id}`} className="btn-secondary">Volver al expediente</Link>} />
      <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="aviso-firma">
        Es una <strong>firma manuscrita capturada</strong>: queda el trazo, el nombre, los últimos 4 dígitos de la cédula, la fecha y una huella del documento. No es una firma digital certificada (Ley 8454): si el trámite la exige, usa la firma digital del despacho.
      </p>
      {canAsk && (
        <section className="card card-pad mb-6">
          <h2 className="mb-3 font-serif text-lg font-semibold">Pedir una firma</h2>
          <CreateSignatureForm matterId={id} docs={docs} />
        </section>
      )}
      <section className="card" aria-label="Firmas pedidas">
        <h2 className="border-b border-ink-100 px-5 py-3 font-serif text-lg font-semibold">Firmas pedidas ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="px-5 py-4 text-sm text-ink-600">Todavía no has pedido ninguna.</p>
        ) : (
          <ul className="divide-y divide-ink-100 text-sm">
            {rows.map((r) => {
              const st = signStatus(r, now);
              return (
                <li key={r.id} className="px-5 py-3" data-testid="firma-fila">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="min-w-0 font-medium">{r.title} <span className={BADGE[st]}>{st}</span></p>
                    <span className="text-xs text-ink-600">Pedida el {formatDateTime(r.createdAt)} · vence el {formatDateTime(r.expiresAt)}</span>
                  </div>
                  {r.signedAt && (
                    <div className="mt-2 rounded-md border border-ink-200 p-3" data-testid="firma-constancia">
                      <p>Firmó <strong>{r.signerName}</strong> (cédula terminada en {r.signerIdLast4}) el {formatDateTime(r.signedAt)}.</p>
                      {r.documentHash && <p className="mt-1 break-all font-mono text-xs text-ink-600">Huella del documento (SHA-256): {r.documentHash}</p>}
                      {r.signaturePng && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`data:image/png;base64,${r.signaturePng}`} alt={`Firma de ${r.signerName}`} className="mt-2 h-24 rounded border border-ink-200 bg-white p-1" />
                      )}
                    </div>
                  )}
                  {st === "pendiente" && canAsk && (
                    <form action={revokeSignatureAction.bind(null, r.id)} className="mt-2">
                      <button className="btn-secondary btn-sm" data-testid="revocar-firma">Revocar el enlace</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
