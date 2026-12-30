import Link from "next/link";
import { and, asc, count, eq, inArray, lt } from "drizzle-orm";
import { Icon, type IconName } from "@/components/icons";
import { db } from "@/db";
import { events, invoices, matters } from "@/db/schema";
import { invoiceAccessSql, matterAccessSql } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { daysUntil, todayISO } from "@/lib/dates";
import { pendingIntakeCount } from "@/lib/intake-db";
import { pendingRequestCount } from "@/lib/matter-write";
import { can } from "@/lib/permissions";

type Item = { key: string; icon: IconName; text: string; detail?: string; href: string; tone: "danger" | "warn" };

/**
 * «Para atender hoy»: lo que no puede esperar, con un enlace directo a cada cosa. Solo muestra lo que de verdad hay:
 * plazos y tareas vencidos, facturas vencidas y solicitudes sin responder. Sin nada, una línea tranquila.
 */
export async function AttentionToday({ user }: { user: CurrentUser }) {
  const sod = new Date(new Date().setHours(0, 0, 0, 0));
  const [late, intake, lateInvoices, accessAsks] = await Promise.all([
    db
      .select({ id: events.id, title: events.title, kind: events.kind, startsAt: events.startsAt, matterId: events.matterId, number: matters.number })
      .from(events)
      .leftJoin(matters, eq(matters.id, events.matterId))
      .where(and(eq(events.assignedId, user.id), eq(events.completed, false), lt(events.startsAt, sod), inArray(events.kind, ["plazo", "tarea"]), matterAccessSql(user, events.matterId, { orNone: true })))
      .orderBy(asc(events.startsAt))
      .limit(3),
    can(user, "solicitudes.gestionar") ? pendingIntakeCount() : Promise.resolve(0),
    can(user, "facturacion.ver")
      ? db.select({ n: count() }).from(invoices).where(and(eq(invoices.status, "emitida"), lt(invoices.dueDate, todayISO()), invoiceAccessSql(user)))
      : Promise.resolve([{ n: 0 }]),
    pendingRequestCount(user),
  ]);
  const items: Item[] = [
    ...late.map((e): Item => {
      const d = Math.abs(daysUntil(e.startsAt));
      return {
        key: `e${e.id}`,
        icon: e.kind === "plazo" ? "alerta" : "tareas",
        text: e.title,
        detail: `${e.kind === "plazo" ? "Plazo vencido" : "Tarea vencida"} hace ${d} ${d === 1 ? "día" : "días"}${e.number ? ` · ${e.number}` : ""}`,
        href: e.matterId ? `/expedientes/${e.matterId}?tab=agenda` : "/agenda?mios=1",
        tone: "danger",
      };
    }),
    ...(lateInvoices[0].n > 0 ? [{ key: "fac", icon: "cobro", text: `${lateInvoices[0].n} ${lateInvoices[0].n === 1 ? "factura vencida" : "facturas vencidas"} sin cobrar`, detail: "Avisos de cobro listos", href: "/cobros", tone: "warn" } satisfies Item] : []),
    ...(accessAsks > 0 ? [{ key: "acc", icon: "llave", text: `${accessAsks} ${accessAsks === 1 ? "pedido de acceso" : "pedidos de acceso"} a tus expedientes`, detail: "Aprueba o rechaza para que puedan editar", href: "/expedientes/solicitudes", tone: "warn" } satisfies Item] : []),
    ...(intake > 0 ? [{ key: "sol", icon: "bandeja", text: `${intake} ${intake === 1 ? "solicitud nueva" : "solicitudes nuevas"} por responder`, detail: "Del formulario público", href: "/solicitudes", tone: "warn" } satisfies Item] : []),
  ];
  if (items.length === 0) {
    return (
      <p className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900" data-testid="atencion-hoy" data-state="vacio">
        <Icon name="check" className="h-5 w-5 shrink-0" />
        Nada urgente: no tienes plazos vencidos, cobros atrasados ni solicitudes sin responder.
      </p>
    );
  }
  return (
    <section className="mb-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 sm:p-4" aria-labelledby="h-atencion" data-testid="atencion-hoy" data-state="con-items">
      <h2 id="h-atencion" className="mb-2 px-1 font-serif text-lg font-semibold text-ink-900">
        Para atender hoy
      </h2>
      <ul className="grid gap-2 md:grid-cols-2">
        {items.map((it) => (
          <li key={it.key}>
            <Link href={it.href} className="lift flex items-center gap-3 rounded-xl border border-ink-200 bg-surface px-3 py-2.5 hover:border-brand-300">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${it.tone === "danger" ? "bg-red-50 text-red-600" : "bg-amber-100 text-amber-800"}`}>
                <Icon name={it.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink-900">{it.text}</span>
                {it.detail && <span className="block truncate text-xs text-ink-600">{it.detail}</span>}
              </span>
              <Icon name="flecha" className="h-4 w-4 shrink-0 text-ink-400" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
