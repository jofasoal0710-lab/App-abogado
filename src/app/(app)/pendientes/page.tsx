import { WARN_PERCENT } from "@/lib/budget";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatDuration } from "@/lib/money";
import { pendingFor, STALE_DAYS } from "@/lib/pending";
import { formatMoney } from "@/lib/money";
import { unreadLabel } from "@/lib/portal-extra-core";
import { can } from "@/lib/permissions";
import { confirmNoticeAction, registerMovementAction, rejectNoticeAction } from "./actions";

export const metadata: Metadata = { title: "Pendientes" };

const KIND: Record<string, string> = { plazo: "Plazo", audiencia: "Audiencia", reunion: "Reunión", tarea: "Tarea" };

function Section({ id, title, hint, count, children }: { id: string; title: string; hint: string; count: number; children: React.ReactNode }) {
  return (
    <section className="card mb-4" aria-labelledby={`pend-${id}`} data-testid={`pend-${id}`}>
      <div className="flex items-baseline justify-between border-b border-ink-100 px-4 py-3">
        <div>
          <h2 id={`pend-${id}`} className="text-sm font-semibold text-ink-900">{title}</h2>
          <p className="text-xs text-ink-600">{hint}</p>
        </div>
        <span className={count > 0 ? "badge-amber" : "badge-gray"}>{count}</span>
      </div>
      {count === 0 ? <p className="px-4 py-3 text-sm text-ink-600">Nada por aquí. 👍</p> : <ul className="divide-y divide-ink-100">{children}</ul>}
    </section>
  );
}

/** Lo que está parado y se puede estar olvidando: una sola lista, con un paso para resolver cada cosa. */
export default async function PendingPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const p = await pendingFor(user);
  const total = p.stale.length + p.unassigned.length + p.drafts.length + p.unbilled.length + p.requests.length + p.messages.length + p.notices.length + p.budgets.length;
  return (
    <div>
      <PageHeader title="Pendientes" subtitle="Lo que está parado y se puede estar olvidando." />
      {sp.ok && <p className="alert-ok mb-4" role="status">Movimiento registrado.</p>}
      {sp.error && <p className="alert-error mb-4" role="alert">{sp.error}</p>}
      {total === 0 && <p className="card mb-4 p-6 text-sm text-ink-700" data-testid="pend-vacio">No hay nada parado. Todo al día.</p>}

      <Section id="mensajes" title="Mensajes de clientes sin leer" hint="Lo que tus clientes escribieron desde su portal." count={p.messages.length}>
        {p.messages.map((m) => (
          <li key={m.matterId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
            <p className="min-w-0"><Link href={`/expedientes/${m.matterId}/mensajes`} className="link">{m.number}</Link> <span className="text-ink-800">{m.title}</span> <span className="text-xs text-ink-600">· {m.client} · {unreadLabel(m.n)}</span></p>
            <Link href={`/expedientes/${m.matterId}/mensajes`} className="btn-secondary btn-sm">Leer y responder</Link>
          </li>
        ))}
      </Section>

      <Section id="avisos-pago" title="Avisos de pago por revisar" hint="El cliente dice que ya pagó: confirma el pago o recházalo." count={p.notices.length}>
        {p.notices.map((n) => (
          <li key={n.id} className="px-4 py-3 text-sm" data-testid="pend-item">
            <p><Link href={`/facturas/${n.invoiceId}`} className="link">{n.number ?? `Factura #${n.invoiceId}`}</Link> <span className="text-ink-800">{n.client}</span> <span className="text-xs text-ink-600">· {formatMoney(n.amountCents)} · comprobante {n.reference} · {formatDate(n.createdAt)}</span></p>
            {n.note && <p className="mt-0.5 text-xs text-ink-600">«{n.note}»</p>}
            {can(user, "facturacion.cobros") && (
              <div className="mt-2 flex flex-wrap gap-2">
                <form action={confirmNoticeAction.bind(null, n.id)}><button className="btn-primary btn-sm" data-testid="confirmar-aviso">Confirmar y registrar el pago</button></form>
                <form action={rejectNoticeAction.bind(null, n.id)}><button className="btn-secondary btn-sm" data-testid="rechazar-aviso">Rechazar</button></form>
              </div>
            )}
          </li>
        ))}
      </Section>

      <Section id="presupuesto" title="Expedientes cerca del presupuesto" hint={`El trabajo registrado llegó al ${WARN_PERCENT} % del presupuesto de honorarios o lo pasó.`} count={p.budgets.length}>
        {p.budgets.map((b) => (
          <li key={b.matterId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
            <p className="min-w-0"><Link href={`/expedientes/${b.matterId}?tab=cobro`} className="link">{b.number}</Link> <span className="text-ink-800">{b.title}</span> <span className="text-xs text-ink-600">· {b.client}</span></p>
            <span className={b.level === "excedido" ? "badge-red" : "badge-amber"}>{b.level === "excedido" ? `Superado (${b.percent} %)` : `${b.percent} % del presupuesto`}</span>
          </li>
        ))}
      </Section>

      <Section id="sin-movimiento" title="Expedientes sin movimiento" hint={`Abiertos o en curso, sin notas, documentos, plazos ni horas hace más de ${STALE_DAYS} días.`} count={p.stale.length}>
        {p.stale.map((m) => (
          <li key={m.id} className="px-4 py-3 text-sm" data-testid="pend-item">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="min-w-0"><Link href={`/expedientes/${m.id}`} className="link">{m.number}</Link> <span className="text-ink-800">{m.title}</span> <span className="text-xs text-ink-600">· {m.client}</span></p>
              <span className="text-xs text-ink-600">{m.days} días sin movimiento</span>
            </div>
            <form action={registerMovementAction.bind(null, m.id)} className="mt-2 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`mov-${m.id}`}>Qué pasó con {m.number}</label>
              <input id={`mov-${m.id}`} name="movimiento" className="input min-w-0 flex-1" placeholder="¿Qué pasó? Ej.: se llamó al juzgado, sigue en trámite" maxLength={2000} required />
              <button className="btn-secondary btn-sm" data-testid="registrar-movimiento">Registrar movimiento</button>
            </form>
          </li>
        ))}
      </Section>

      <Section id="sin-responsable" title="Plazos y tareas sin responsable" hint="Nadie los tiene asignados: asígnalos para que lleguen a alguien." count={p.unassigned.length}>
        {p.unassigned.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
            <p className="min-w-0"><span className="text-ink-900">{e.title}</span> <span className="text-xs text-ink-600">· {KIND[e.kind] ?? e.kind} · {formatDate(e.startsAt)}{e.number ? ` · ${e.number}` : ""}</span></p>
            <Link href={`/agenda/${e.id}/editar`} className="btn-secondary btn-sm">Asignar</Link>
          </li>
        ))}
      </Section>

      {(
        <Section id="pedidos" title="Pedidos de documentos sin responder" hint="Llevan más de 7 días y al cliente le falta enviar algo." count={p.requests.length}>
          {p.requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
              <p className="min-w-0"><Link href={`/expedientes/${r.matterId}?tab=documentos`} className="link">{r.number}</Link> <span className="text-ink-800">faltan {r.missing} documento{r.missing === 1 ? "" : "s"}</span> <span className="text-xs text-ink-600">· pedido el {formatDate(r.createdAt)}</span></p>
              <Link href={`/expedientes/${r.matterId}?tab=documentos`} className="btn-secondary btn-sm">Ver pedido</Link>
            </li>
          ))}
        </Section>
      )}

      <Section id="borradores" title="Facturas sin emitir" hint="Borradores de más de 3 días." count={p.drafts.length}>
        {p.drafts.map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
            <p className="min-w-0"><span className="text-ink-900">Borrador #{i.id}</span> <span className="text-xs text-ink-600">· {i.client} · creado el {formatDate(i.createdAt)}</span></p>
            <Link href={`/facturas/${i.id}`} className="btn-secondary btn-sm">Revisar</Link>
          </li>
        ))}
      </Section>

      <Section id="horas" title="Horas sin facturar de hace más de 30 días" hint="Trabajo hecho que todavía no llegó a una factura." count={p.unbilled.length}>
        {p.unbilled.map((u) => (
          <li key={u.matterId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm" data-testid="pend-item">
            <p className="min-w-0"><Link href={`/expedientes/${u.matterId}?tab=horas`} className="link">{u.number}</Link> <span className="text-ink-800">{formatDuration(u.minutes)}</span> <span className="text-xs text-ink-600">· desde el {formatDate(u.oldest)}</span></p>
            <Link href={`/facturas/nueva?expediente=${u.matterId}`} className="btn-secondary btn-sm">Facturar</Link>
          </li>
        ))}
      </Section>
    </div>
  );
}
