import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { portalMessages } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { threadFor } from "@/lib/portal-extra";
import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "Mensajes del cliente" };
export const dynamic = "force-dynamic";

/** Lo que el cliente escribió desde su portal y las respuestas del despacho. */
export default async function MatterMessagesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const matter = await getAccessibleMatter(user, id);
  if (!matter) notFound();
  const thread = await threadFor(id);
  const fresh = new Set(thread.filter((t) => t.side === "cliente" && !t.readAt).map((t) => t.id));
  // Al abrir la conversación, lo del cliente queda leído (la primera vez todavía se ve como nuevo).
  if (fresh.size) await db.update(portalMessages).set({ readAt: new Date() }).where(and(eq(portalMessages.matterId, id), eq(portalMessages.fromSide, "cliente")));
  return (
    <div>
      <PageHeader title="Mensajes del cliente" subtitle={`${matter.number} · ${matter.title}`} actions={<Link href={`/expedientes/${id}`} className="btn-secondary">Volver al expediente</Link>} />
      <section className="card card-pad mb-4" aria-label="Conversación" data-testid="conversacion">
        {thread.length === 0 ? (
          <p className="text-sm text-ink-600">El cliente todavía no ha escrito. Cuando lo haga desde su portal, aparecerá aquí.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {thread.map((t) => (
              <li key={t.id} className={`rounded-md border p-2 ${t.side === "cliente" ? "mr-6 border-ink-200 bg-surface" : "ml-6 border-brand-200 bg-brand-50/60"}`} data-testid={`msg-${t.side}`}>
                <p className="text-xs text-ink-600">
                  {t.side === "cliente" ? "Cliente" : (t.author ?? "Despacho")} · {formatDateTime(t.createdAt)}
                  {fresh.has(t.id) && <span className="badge-blue ml-2">Nuevo</span>}
                </p>
                <p className="whitespace-pre-line">{t.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card card-pad">
        <ReplyForm matterId={id} shared={matter.portalShared} />
      </section>
    </div>
  );
}
