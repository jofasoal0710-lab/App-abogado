import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { requirePermission } from "@/lib/auth";
import { addDaysISO, todayISO } from "@/lib/dates";
import { errorRate, problemScreens, type UsageRow } from "@/lib/usage";
import { averageRating, stars } from "@/lib/feedback-core";

export const metadata: Metadata = { title: "Uso de la app" };

const PERIODS = [7, 30, 90] as const;

/** Qué pantallas usa el equipo y dónde falla: para decidir con datos qué mejorar. Solo rutas genéricas, sin contenido. */
export default async function UsagePage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  await requirePermission("equipo.gestionar");
  const sp = await searchParams;
  const days = (PERIODS as readonly number[]).includes(Number(sp.dias)) ? Number(sp.dias) : 30;
  const since = addDaysISO(todayISO(), -days);
  const [rowsRes, activeRes, totalUsersRes] = await Promise.all([
    db.execute<{ path: string; views: number; errors: number; users: number }>(sql`
      select path, sum(views)::int as views, sum(errors)::int as errors, count(distinct user_id)::int as users
      from usage_daily where day >= ${since} group by path order by sum(views) desc limit 200`),
    db.execute<{ day: string; n: number }>(sql`select day::text as day, count(distinct user_id)::int as n from usage_daily where day >= ${since} group by day order by day`),
    db.execute<{ n: number }>(sql`select count(*)::int as n from users where active`),
  ]);
  const opinionRows = (await db.execute<{ rating: number }>(sql`select rating from matter_feedback where answered_at is not null and answered_at >= ${since}::date`)).rows;
  const opinionAvg = averageRating(opinionRows.map((o) => Number(o.rating)));
  const rows: UsageRow[] = rowsRes.rows;
  const problems = problemScreens(rows);
  const top = rows.slice(0, 15);
  const maxViews = Math.max(1, ...top.map((r) => r.views));
  const activeDays = activeRes.rows;
  const totalUsers = totalUsersRes.rows[0]?.n ?? 0;
  const totalViews = rows.reduce((a, r) => a + r.views, 0);

  return (
    <>
      <PageHeader
        title="Uso de la app"
        subtitle="Qué pantallas se usan más y dónde aparece un error. Solo se guarda la ruta genérica (por ejemplo /expedientes/:id), nunca el contenido ni datos de clientes."
        actions={
          <nav aria-label="Periodo" className="flex gap-1">
            {PERIODS.map((p) => (
              <Link key={p} href={`/equipo/uso?dias=${p}`} aria-current={p === days ? "page" : undefined} className={p === days ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
                {p} días
              </Link>
            ))}
          </nav>
        }
      />
      <section className="card card-pad mb-4" aria-labelledby="opiniones-h" data-testid="opiniones-clientes">
        <h2 id="opiniones-h" className="font-serif text-lg font-semibold">Opinión de los clientes</h2>
        {opinionAvg === null ? (
          <p className="mt-1 text-sm text-ink-600">Todavía nadie contestó en estos {days} días. La opinión se pide desde un expediente cerrado.</p>
        ) : (
          <p className="mt-1 text-sm text-ink-800"><span className="text-xl text-amber-600" aria-hidden="true">{stars(Math.round(opinionAvg))}</span> <strong>{String(opinionAvg).replace(".", ",")}</strong> de 5, según {opinionRows.length} {opinionRows.length === 1 ? "respuesta" : "respuestas"} en {days} días.</p>
        )}
      </section>
      {rows.length === 0 ? (
        <div className="card"><EmptyState title="Todavía no hay datos de uso">Se empiezan a contar cuando el equipo navega por la app.</EmptyState></div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3" data-testid="uso-resumen">
            <div className="card card-pad"><p className="text-xs text-ink-600">Visitas a pantallas</p><p className="text-2xl font-semibold text-ink-900">{totalViews}</p></div>
            <div className="card card-pad"><p className="text-xs text-ink-600">Personas activas (de {totalUsers})</p><p className="text-2xl font-semibold text-ink-900">{Math.max(0, ...activeDays.map((d) => d.n))}</p><p className="text-xs text-ink-600">máximo en un día</p></div>
            <div className="card card-pad"><p className="text-xs text-ink-600">Pantallas con errores</p><p className={`text-2xl font-semibold ${problems.length ? "text-red-700" : "text-ink-900"}`}>{problems.length}</p></div>
          </div>

          <section className="card" aria-labelledby="top-h">
            <h2 id="top-h" className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">Las más usadas</h2>
            <ul className="divide-y divide-ink-100" data-testid="uso-top">
              {top.map((r) => (
                <li key={r.path} className="px-4 py-2 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <code className="text-ink-900">{r.path}</code>
                    <span className="text-xs text-ink-600">{r.views} visitas · {r.users} {r.users === 1 ? "persona" : "personas"}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true"><div className="h-full bg-brand-500" style={{ width: `${Math.max(2, Math.round((r.views * 100) / maxViews))}%` }} /></div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card" aria-labelledby="err-h">
            <h2 id="err-h" className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">Pantallas donde se vio un error</h2>
            {problems.length === 0 ? (
              <p className="px-4 py-3 text-sm text-ink-600" data-testid="uso-sin-errores">Ninguna en este periodo. 👍</p>
            ) : (
              <ul className="divide-y divide-ink-100" data-testid="uso-errores">
                {problems.map((r) => (
                  <li key={r.path} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 text-sm">
                    <code className="text-ink-900">{r.path}</code>
                    <span className="badge-red">{r.errors} {r.errors === 1 ? "error" : "errores"} · {errorRate(r)} %</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
