import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { loadHealth } from "@/lib/health";
import { overallHealth, type HealthStatus } from "@/lib/health-core";

export const metadata: Metadata = { title: "Salud de la app" };
export const dynamic = "force-dynamic";

const ICON: Record<HealthStatus, string> = { ok: "✓", aviso: "!", error: "✕" };
const WORD: Record<HealthStatus, string> = { ok: "Bien", aviso: "Atención", error: "Falla" };
const CLS: Record<HealthStatus, string> = { ok: "bg-emerald-100 text-emerald-900", aviso: "bg-amber-100 text-amber-900", error: "bg-red-100 text-red-900" };

/** Todo lo que puede fallar en producción, en una sola pantalla: en verde, amarillo o rojo, con qué hacer. Nunca muestra claves. */
export default async function HealthPage() {
  await requirePermission("seguridad.ver");
  const { checks, version, at } = await loadHealth();
  const overall = overallHealth(checks);
  const problems = checks.filter((c) => c.status !== "ok").length;
  return (
    <>
      <PageHeader
        title="Salud de la app"
        subtitle={`Revisado el ${at.toLocaleString("es-CR", { dateStyle: "long", timeStyle: "short" })}${version ? ` · versión ${version}` : ""}`}
        actions={
          <Link href="/seguridad" className="btn-secondary">
            Volver a seguridad
          </Link>
        }
      />
      <p className={`mb-4 rounded-md px-3 py-2 text-sm font-medium ${CLS[overall]}`} role="status" data-testid="salud-resumen">
        {overall === "ok" ? "Todo en orden." : problems === 1 ? "Hay 1 cosa que revisar." : `Hay ${problems} cosas que revisar.`}
      </p>
      <ul className="card divide-y divide-ink-100" data-testid="salud-lista">
        {checks.map((c) => (
          <li key={c.key} className="flex gap-3 p-4" data-testid={`salud-${c.key}`} data-status={c.status}>
            <span className={`mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-xs font-bold ${CLS[c.status]}`} aria-label={WORD[c.status]}>
              {ICON[c.status]}
            </span>
            <div className="min-w-0">
              <p className="font-medium text-ink-900">
                {c.label} <span className="sr-only">: {WORD[c.status]}</span>
              </p>
              <p className="text-sm text-ink-700">{c.detail}</p>
              {c.fix && <p className="mt-0.5 text-sm text-ink-600">Qué hacer: {c.fix}</p>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
