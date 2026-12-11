import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients } from "@/db/schema";
import { requireMatterPage } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { formatDate, todayISO } from "@/lib/dates";
import { buildClosingLetter, closingChecks } from "@/lib/matter-closing";
import { BILLING_CHECKS, loadClosingFacts } from "@/lib/matter-closing-db";
import { can } from "@/lib/permissions";
import { closeMatterAction } from "./actions";
import { ClosingForm } from "./closing-form";

export const metadata: Metadata = { title: "Cerrar expediente" };

export default async function CloseMatterPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const matter = await requireMatterPage(user, id);
  const base = `/expedientes/${id}`;

  if (matter.status === "cerrado" || matter.status === "archivado") {
    return (
      <>
        <PageHeader title="Cerrar expediente" subtitle={`${matter.number} · ${matter.title}`} />
        <div className="card p-5 text-sm">
          Este expediente ya está {matter.status}{matter.closedAt ? ` desde el ${formatDate(matter.closedAt)}` : ""}.{" "}
          <Link href={base} className="link">Volver al expediente</Link>
        </div>
      </>
    );
  }

  const seesBilling = can(user, "facturacion.ver");
  const [facts, client] = await Promise.all([
    loadClosingFacts(id),
    db.query.clients.findFirst({ where: eq(clients.id, matter.clientId), columns: { name: true } }),
  ]);
  const checks = closingChecks(facts).filter((c) => seesBilling || !BILLING_CHECKS.has(c.key));
  const warnings = checks.filter((c) => !c.ok);
  const letter = buildClosingLetter({
    clientName: client?.name ?? "cliente",
    matterTitle: matter.title,
    matterNumber: matter.number,
    firmName: config.firmName,
    senderName: user.name,
    date: formatDate(todayISO()),
    fundBalanceCents: seesBilling ? facts.fundBalanceCents : 0,
    outstandingCents: seesBilling ? facts.outstandingCents : 0,
  });

  return (
    <>
      <PageHeader
        title="Cerrar expediente"
        subtitle={`${matter.number} · ${matter.title}`}
        actions={<Link href={base} className="btn-ghost">← Volver al expediente</Link>}
      />
      <section className="card mb-6 p-5" aria-labelledby="lista-cierre">
        <h2 id="lista-cierre" className="mb-1 font-semibold text-ink-900">Lista de control</h2>
        <p className="mb-4 text-sm text-ink-500">
          {warnings.length === 0
            ? "Todo en orden: no queda nada pendiente."
            : `Antes de cerrar conviene resolver ${warnings.length === 1 ? "un asunto" : `${warnings.length} asuntos`}.`}
        </p>
        <ul className="divide-y divide-ink-100">
          {checks.map((c) => (
            <li key={c.key} className="flex flex-wrap items-start gap-3 py-3" data-check={c.key} data-ok={c.ok ? "1" : "0"}>
              <span
                aria-hidden
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  c.ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
                }`}
              >
                {c.ok ? "✓" : "!"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink-900">
                  <span className="sr-only">{c.ok ? "Listo: " : "Pendiente: "}</span>
                  {c.title}
                </p>
                <p className="text-sm text-ink-600">{c.detail}</p>
              </div>
              {!c.ok && (
                <Link href={`${base}?tab=${c.tab}`} className="btn-secondary btn-sm">
                  {c.linkLabel}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
      <ClosingForm action={closeMatterAction.bind(null, id)} letter={letter} warnings={warnings.length} openRequests={facts.openRequests} />
    </>
  );
}
