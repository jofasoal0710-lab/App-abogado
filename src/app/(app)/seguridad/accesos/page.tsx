import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, type SQL } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, matters, readAudit, users } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { appLocale } from "@/lib/locale";
import { READ_VERBS, readsSince } from "@/lib/read-audit";

export const metadata: Metadata = { title: "Accesos a lo confidencial" };

const RANGES: Record<string, { label: string; days: number }> = {
  "7": { label: "7 días", days: 7 },
  "30": { label: "30 días", days: 30 },
  "90": { label: "90 días", days: 90 },
};

/** Quién abrió o descargó algo de un expediente restringido o confidencial, o de un cliente confidencial. */
export default async function AccessReadsPage({ searchParams }: { searchParams: Promise<{ dias?: string; persona?: string }> }) {
  await requirePermission("seguridad.ver");
  const sp = await searchParams;
  const range = RANGES[sp.dias ?? "30"] ?? RANGES["30"];
  const since = readsSince(range.days);
  const personId = Number(sp.persona);
  const filters: SQL[] = [gte(readAudit.createdAt, since)];
  if (Number.isInteger(personId) && personId > 0) filters.push(eq(readAudit.userId, personId));
  const rows = await db
    .select({
      id: readAudit.id, at: readAudit.createdAt, kind: readAudit.kind, detail: readAudit.detail, userId: readAudit.userId, who: users.name,
      matterId: readAudit.matterId, matterNumber: matters.number, clientId: readAudit.clientId, clientName: clients.name,
    })
    .from(readAudit)
    .leftJoin(users, eq(users.id, readAudit.userId))
    .leftJoin(matters, eq(matters.id, readAudit.matterId))
    .leftJoin(clients, eq(clients.id, readAudit.clientId))
    .where(and(...filters))
    .orderBy(desc(readAudit.createdAt), desc(readAudit.id))
    .limit(300);

  // Resumen por persona: a quién mirar primero si alguien abrió mucho en poco tiempo.
  const perPerson = new Map<number | null, { name: string; n: number }>();
  for (const r of rows) {
    const cur = perPerson.get(r.userId) ?? { name: r.who ?? "Cuenta eliminada", n: 0 };
    cur.n += 1;
    perPerson.set(r.userId, cur);
  }
  const people = [...perPerson.entries()].sort((a, b) => b[1].n - a[1].n);
  const q = (p: Record<string, string | undefined>) =>
    "?" + new URLSearchParams(Object.entries({ dias: sp.dias, persona: sp.persona, ...p }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Accesos a lo confidencial"
        subtitle="Quién abrió o descargó algo de un expediente restringido o confidencial, o de un cliente confidencial. Lo abierto a todo el equipo no se registra. Se muestra lo más reciente primero."
        actions={<Link href="/seguridad" className="btn-secondary">Registro de seguridad</Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-testid="accesos-filtros">
        {Object.entries(RANGES).map(([k, r]) => (
          <Link key={k} href={q({ dias: k })} className={(sp.dias ?? "30") === k ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{r.label}</Link>
        ))}
        {sp.persona && <Link href={q({ persona: undefined })} className="btn-ghost btn-sm">Quitar el filtro de persona</Link>}
      </div>
      {people.length > 0 && (
        <section className="card card-pad mb-4" aria-labelledby="por-persona">
          <h2 id="por-persona" className="font-serif text-lg font-semibold">Por persona</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {people.map(([id, p]) => (
              <li key={String(id)}>
                {id === null ? <span className="badge-gray">{p.name} · {p.n}</span> : <Link href={q({ persona: String(id) })} className="badge-blue hover:underline">{p.name} · {p.n}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div tabIndex={0} className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs uppercase text-ink-500">
            <tr><th className="px-4 py-2">Cuándo</th><th className="px-4 py-2">Quién</th><th className="px-4 py-2">Qué hizo</th><th className="px-4 py-2">Dónde</th><th className="px-4 py-2">Detalle</th></tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap px-4 py-2">{r.at.toLocaleString(appLocale(), { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="px-4 py-2">{r.who ?? <span className="text-ink-500">Cuenta eliminada</span>}</td>
                <td className="px-4 py-2">{READ_VERBS[r.kind]}</td>
                <td className="px-4 py-2">
                  {r.matterId ? <Link className="link whitespace-nowrap" href={`/expedientes/${r.matterId}`}>{r.matterNumber}</Link> : r.clientId ? <Link className="link" href={`/clientes/${r.clientId}`}>{r.clientName}</Link> : "—"}
                </td>
                <td className="px-4 py-2 text-ink-700">{r.detail}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-ink-500">Nadie abrió nada confidencial en este periodo.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length === 300 && <p className="mt-2 text-xs text-ink-500">Se muestran los 300 más recientes; usa el filtro de persona o un periodo más corto.</p>}
    </>
  );
}
