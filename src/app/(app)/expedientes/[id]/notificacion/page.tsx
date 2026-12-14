import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, PageHeader } from "@/components/ui";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDate, todayISO } from "@/lib/dates";
import { saneISOOr } from "@/lib/date-limits";
import { codeForArea, getNotificationKind, NOTIFICATION_KINDS, PROC_CODES, proposeDeadlines, type ProcCode } from "@/lib/notification-deadlines";
import { saveNotificationAction } from "./actions";

export const metadata: Metadata = { title: "Llegó una notificación" };

export default async function NotificationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string; fecha?: string; cierre?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const matterId = Number(id);
  if (!Number.isInteger(matterId) || matterId <= 0) notFound();
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) notFound();
  const sp = await searchParams;
  const first = codeForArea(matter.area);
  const codes = [first, ...(Object.keys(PROC_CODES) as ProcCode[]).filter((c) => c !== first)];
  const kind = getNotificationKind(sp.tipo);
  const fecha = saneISOOr(sp.fecha, todayISO());
  const cierre = sp.cierre === "1";
  const proposed = kind ? proposeDeadlines(kind.id, fecha, { closure: cierre }) : [];
  const back = `/expedientes/${matterId}?tab=agenda`;

  return (
    <>
      <PageHeader title="Llegó una notificación" subtitle={<>{matter.number} · {matter.title}</>} actions={<Link href={back} className="btn-secondary">← Volver al expediente</Link>} />
      <form method="get" className="card mb-6 grid gap-4 p-5 sm:grid-cols-[1fr_auto_auto] sm:items-end" data-testid="notificacion-datos">
        <Field label="¿Qué se notificó?">
          <select name="tipo" className="input" defaultValue={kind?.id ?? ""} required>
            <option value="" disabled>Elige la resolución…</option>
            {codes.map((c) => (
              <optgroup key={c} label={PROC_CODES[c]}>
                {NOTIFICATION_KINDS.filter((k) => k.code === c).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Fecha de la notificación">
          <input type="date" name="fecha" min="1990-01-01" max="2090-12-31" className="input" defaultValue={fecha} required />
        </Field>
        <button type="submit" className="btn-primary">Ver los plazos</button>
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="checkbox" name="cierre" value="1" defaultChecked={cierre} /> Descontar el cierre colectivo de fin de año del Poder Judicial (24 de diciembre al 2 de enero, orientativo)
        </label>
        {first === "cpc" && !["civil", "mercantil", "inmobiliario"].includes(matter.area) && (
          <p className="text-sm text-ink-500 sm:col-span-3">Para esta materia elige el código procesal que corresponda al proceso; la lista muestra primero el Procesal Civil.</p>
        )}
      </form>

      {kind && proposed.length > 0 && (
        <ActionForm action={saveNotificationAction.bind(null, matterId)} className="card p-5">
          <input type="hidden" name="tipo" value={kind.id} />
          <input type="hidden" name="fecha" value={fecha} />
          {cierre && <input type="hidden" name="cierre" value="1" />}
          <h2 className="mb-1 text-lg font-semibold">Plazos que corren</h2>
          <p className="mb-4 text-sm text-ink-500">
            {kind.label} notificada el {formatDate(fecha)} ({PROC_CODES[kind.code]}). Se cuentan días hábiles desde el día siguiente, sin fines de semana ni feriados. Marca los que quieras llevar a Control de plazos; quedan a las 16:00 del último día, a tu nombre.
          </p>
          <ul className="mb-4 space-y-3" data-testid="plazos-propuestos">
            {proposed.map((d) => (
              <li key={d.key} className="rounded-lg border border-ink-200 p-3">
                <label className="flex items-start gap-3">
                  <input type="checkbox" name={`sel_${d.key}`} value="1" defaultChecked className="mt-1" />
                  <span className="flex-1">
                    <span className="block font-medium">{d.label}: {d.days} días hábiles · vence el <strong data-testid={`vence-${d.key}`}>{formatDate(d.due)}</strong></span>
                    <span className="block text-sm text-ink-500">{d.article}</span>
                  </span>
                </label>
                <Field label="Título del plazo" className="mt-2">
                  <input name={`titulo_${d.key}`} className="input" defaultValue={`${d.title}: ${matter.number}`} maxLength={250} />
                </Field>
              </li>
            ))}
          </ul>
          <Field label="Detalle (opcional)" hint="Por ejemplo, el número de resolución o lo que dice.">
            <input name="detalle" className="input" maxLength={500} />
          </Field>
          <p className="mt-3 text-sm text-ink-500">Cálculo orientativo: revisa la norma y la forma de notificación en cada caso.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <SubmitButton>Guardar y agregar a Control de plazos</SubmitButton>
            <Link href={back} className="btn-secondary">Cancelar</Link>
          </div>
        </ActionForm>
      )}
    </>
  );
}
