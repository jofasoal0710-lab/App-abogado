import type { Metadata } from "next";
import Link from "next/link";
import { Field, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { laborSettlement, procedureDeadline } from "@/lib/calculators";
import { holidayName } from "@/lib/cr-holidays";
import { formatDate, todayISO } from "@/lib/dates";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { OtherAreaTools } from "./otras-materias";
import { FavoriteStar, ToolsHome } from "./tool-cards";
import { CalcMemory } from "./calc-memory";
import { ResultBox, type ResultContext } from "./result-box";
import { db } from "@/db";
import { matterNotifications, matters, users } from "@/db/schema";
import { getAccessibleMatter, matterAccessSql } from "@/lib/access";
import { and, desc, eq, notInArray } from "drizzle-orm";
import { cleanToolIds, pushRecent, RECENT_MAX, toolFromParams, withCasePrefill } from "@/lib/tools-catalog";
import { amparoDeadline, CIVIL_CLAIMS, civilPrescription, type CivilClaim } from "@/lib/civil";
import { alimonyArrears, divorceAgreementDeadline, pensionYear, unionCaducity } from "@/lib/familia";
import { actionPrescription, fmtYears, PENALTY_KIND_LABELS, penaltyPrescription, type PenaltyKind } from "@/lib/penal";

export const metadata: Metadata = { title: "Herramientas" };

type SP = Record<string, string | undefined>;
import { isDeadlineBase } from "@/lib/date-limits";
const isoOk = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const colones = (n: number) => formatMoney(Math.round(n * 100));

/** Calculadoras: liquidación laboral y vencimiento de plazos procesales. */
export default async function ToolsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const rawSp = await searchParams;
  const today = todayISO();
  const [row] = await db.select({ favs: users.toolFavorites, recent: users.toolRecent }).from(users).where(eq(users.id, user.id));
  const favorites = cleanToolIds(row?.favs ?? []);
  const tool = toolFromParams(rawSp);
  // Abierta desde un expediente: se recuerda en los formularios y el resultado se guarda allí.
  const expMatter = /^\d{1,9}$/.test(rawSp.expediente ?? "") ? await getAccessibleMatter(user, Number(rawSp.expediente)) : null;
  // Con los datos del caso guardados en el expediente, la calculadora se abre ya rellenada.
  const [lastNotif] = expMatter
    ? await db.select({ on: matterNotifications.notifiedOn }).from(matterNotifications).where(eq(matterNotifications.matterId, expMatter.id)).orderBy(desc(matterNotifications.notifiedOn), desc(matterNotifications.id)).limit(1)
    : [];
  const sp = withCasePrefill(rawSp, expMatter ? { ...expMatter, lastNotified: lastNotif?.on } : null);
  const exp = expMatter ? { id: expMatter.id, label: `${expMatter.number} · ${expMatter.title}` } : null;
  const expBanner = exp && (
    <p className="mb-5 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2 text-sm text-ink-800" data-testid="desde-expediente">
      Calculando para el expediente <strong>{exp.label}</strong>.{" "}
      <Link href={`/expedientes/${exp.id}`} className="font-medium text-brand-700 underline">
        Volver al expediente
      </Link>
    </p>
  );
  if (!tool) {
    return (
      <>
        <PageHeader title="Herramientas" subtitle="Calculadoras con la ley costarricense. Abre solo la que necesitas." />
        {expBanner}
        <ToolsHome favorites={favorites} recent={cleanToolIds(row?.recent ?? [], RECENT_MAX)} matterId={exp?.id} />
      </>
    );
  }
  const only = tool.id;
  const matterOptions = exp
    ? []
    : (
        await db
          .select({ id: matters.id, number: matters.number, title: matters.title })
          .from(matters)
          .where(and(matterAccessSql(user, matters.id), notInArray(matters.status, ["cerrado", "archivado"])))
          .orderBy(desc(matters.id))
          .limit(300)
      ).map((m) => ({ id: m.id, label: `${m.number} · ${m.title}` }));
  const rctx: ResultContext = { toolId: tool.id, matter: exp, matters: matterOptions };
  const recent = pushRecent(cleanToolIds(row?.recent ?? []), tool.id);
  if (recent.join() !== (row?.recent ?? []).join()) {
    await db.update(users).set({ toolRecent: recent }).where(eq(users.id, user.id));
  }

  // Liquidación
  let settlement: ReturnType<typeof laborSettlement> | null = null;
  let settlementError: string | null = null;
  if (sp.calc === "liquidacion") {
    const salary = parseMoneyToCents(sp.salario ?? "");
    const vac = sp.vacaciones?.trim() ? Number(sp.vacaciones.replace(",", ".")) : undefined;
    const ag = sp.aguinaldo?.trim() ? parseMoneyToCents(sp.aguinaldo) : undefined;
    if (!isoOk(sp.ingreso) || !isoOk(sp.salida) || sp.ingreso! >= sp.salida!) settlementError = "Revisa las fechas de ingreso y salida.";
    else if (!salary || salary <= 0) settlementError = "Indica el salario promedio mensual de los últimos seis meses.";
    else if (vac !== undefined && (!Number.isFinite(vac) || vac < 0 || vac > 365)) settlementError = "Los días de vacaciones no son válidos.";
    else
      settlement = laborSettlement({
        start: sp.ingreso!,
        end: sp.salida!,
        avgMonthlySalary: salary / 100,
        withoutJustCause: sp.causa !== "justa",
        noticeGiven: sp.preaviso === "si",
        pendingVacationDays: vac,
        aguinaldoBase: ag ? ag / 100 : undefined,
      });
  }

  // Plazo
  let deadline: ReturnType<typeof procedureDeadline> | null = null;
  let deadlineError: string | null = null;
  if (sp.calc === "plazo") {
    const n = Number(sp.cantidad);
    const unit = sp.unidad === "meses" || sp.unidad === "anos" ? sp.unidad : "dias";
    if (!isoOk(sp.notificado) || !isDeadlineBase(sp.notificado)) deadlineError = "Indica la fecha de notificación (entre 1990 y 2090).";
    else if (!Number.isInteger(n) || n < 1 || n > (unit === "dias" ? 365 : 60)) deadlineError = "La duración del plazo no es válida.";
    else {
      const closed: string[] = [];
      if (sp.cierre === "si") {
        // Cierre colectivo de fin de año del Poder Judicial (fechas orientativas: confírmalas cada año).
        for (const y of [Number(sp.notificado!.slice(0, 4)), Number(sp.notificado!.slice(0, 4)) + 1])
          for (const d of [`${y - 1}-12-24`, `${y - 1}-12-26`, `${y - 1}-12-27`, `${y - 1}-12-28`, `${y - 1}-12-29`, `${y - 1}-12-30`, `${y - 1}-12-31`, `${y}-01-02`]) closed.push(d);
      }
      deadline = procedureDeadline({ notified: sp.notificado!, amount: n, unit, closedDays: closed });
    }
  }

  // Prescripción penal
  let prescription: ReturnType<typeof actionPrescription> | null = null;
  let penalty: ReturnType<typeof penaltyPrescription> | null = null;
  let prescriptionError: string | null = null;
  if (sp.calc === "prescripcion") {
    const kind = (Object.keys(PENALTY_KIND_LABELS) as PenaltyKind[]).includes(sp.tipo as PenaltyKind) ? (sp.tipo as PenaltyKind) : "prision";
    const max = Number((sp.maximo ?? "").replace(",", "."));
    if (!isoOk(sp.hecho)) prescriptionError = "Indica la fecha del hecho (consumación, último acto de la tentativa o cese del delito continuo).";
    else if (kind === "prision" && (!Number.isFinite(max) || max <= 0 || max > 50)) prescriptionError = "Indica el máximo de la pena de prisión en años (p. ej. 6 o 4,5).";
    else if (kind === "sexual_menor" && !isoOk(sp.mayoria)) prescriptionError = "Indica la fecha en que la víctima cumplió o cumplirá 18 años.";
    else if (sp.interrupcion && !isoOk(sp.interrupcion)) prescriptionError = "La fecha del último acto interruptor no es válida.";
    else
      prescription = actionPrescription({
        kind,
        maxPenaltyYears: max,
        committedOn: sp.hecho!,
        victimAdultOn: isoOk(sp.mayoria) ? sp.mayoria : null,
        lastInterruptionOn: isoOk(sp.interrupcion) ? sp.interrupcion : null,
      });
  }
  if (sp.calc === "pena") {
    const years = Number((sp.condena ?? "").replace(",", "."));
    const kind = sp.clase === "multa" || sp.clase === "contravencion" ? sp.clase : "prision";
    if (!isoOk(sp.firme)) prescriptionError = "Indica la fecha en que la sentencia quedó firme.";
    else if (kind === "prision" && (!Number.isFinite(years) || years <= 0 || years > 50)) prescriptionError = "Indica la pena impuesta en años.";
    else penalty = penaltyPrescription({ sentenceYears: years || 0, kind, firmOn: sp.firme! });
  }

  // Familia
  let pension: ReturnType<typeof pensionYear> | null = null;
  let arrears: ReturnType<typeof alimonyArrears> | null = null;
  let famDeadline: { due: string; rule: string } | null = null;
  let familyError: string | null = null;
  if (sp.calc === "pension") {
    const monthly = parseMoneyToCents(sp.cuota ?? "");
    const owed = sp.adeudadas?.trim() ? Number(sp.adeudadas) : 0;
    if (!monthly || monthly <= 0) familyError = "Indica el monto de la cuota alimentaria mensual.";
    else if (!Number.isInteger(owed) || owed < 0 || owed > 240) familyError = "Las cuotas adeudadas deben ser un número entero de meses.";
    else {
      pension = pensionYear(monthly, { escolar: sp.escolar === "si" });
      if (owed > 0) arrears = alimonyArrears({ monthlyCents: monthly, monthsOwed: owed, order: Number(sp.orden) || 1 });
    }
  }
  if (sp.calc === "familia_plazo") {
    if (!isoOk(sp.desde)) familyError = "Indica la fecha.";
    else famDeadline = sp.tipo === "convenio" ? divorceAgreementDeadline(sp.desde!) : unionCaducity(sp.desde!);
  }

  // Civil y constitucional
  let civil: ReturnType<typeof civilPrescription> | null = null;
  let amparoRes: ReturnType<typeof amparoDeadline> | null = null;
  let civilError: string | null = null;
  if (sp.calc === "prescripcion_civil") {
    const claim = (Object.keys(CIVIL_CLAIMS) as CivilClaim[]).includes(sp.credito as CivilClaim) ? (sp.credito as CivilClaim) : "general";
    if (!isoOk(sp.exigible)) civilError = "Indica desde cuándo es exigible la obligación.";
    else if (sp.interrupcion_civil && !isoOk(sp.interrupcion_civil)) civilError = "La fecha de la interrupción no es válida.";
    else civil = civilPrescription({ claim, exigibleOn: sp.exigible!, lastInterruptionOn: isoOk(sp.interrupcion_civil) ? sp.interrupcion_civil : null });
  }
  if (sp.calc === "amparo") {
    if (!isoOk(sp.desde_amparo)) civilError = "Indica la fecha.";
    else amparoRes = amparoDeadline({ from: sp.desde_amparo!, patrimonial: sp.patrimonial === "si" });
  }

  return (
    <>
      <PageHeader
        title={tool.title}
        subtitle="Cálculo orientativo con la ley costarricense: revisa cada caso."
        actions={<FavoriteStar id={tool.id} on={favorites.includes(tool.id)} size="lg" />}
      />
      <p className="-mt-3 mb-5 text-sm">
        <Link href={exp ? `/herramientas?expediente=${exp.id}` : "/herramientas"} className="font-medium text-brand-700 hover:underline">
          ← Todas las herramientas
        </Link>
      </p>
      <CalcMemory toolId={only} restore={!rawSp.calc && !exp} />
      {expBanner}
      <div className="grid gap-6">
        {only === "liquidacion" && (
        <section id="liquidacion" className="card card-pad">
          <h2 className="mb-1 font-serif text-lg font-semibold">Liquidación laboral</h2>
          <p className="mb-4 text-sm text-ink-600">Preaviso (art. 28), cesantía (art. 29), vacaciones (arts. 153 y 156) y aguinaldo (Ley 2412). Salario diario = promedio de 6 meses ÷ 30 (art. 30).</p>
          <form className="grid gap-3 sm:grid-cols-2" action="/herramientas">
            <input type="hidden" name="calc" value="liquidacion" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
            <Field label="Fecha de ingreso">
              <input className="input" type="date" name="ingreso" defaultValue={sp.ingreso ?? ""} required />
            </Field>
            <Field label="Fecha de salida">
              <input className="input" type="date" name="salida" defaultValue={sp.salida ?? today} required />
            </Field>
            <Field label="Salario promedio mensual (últimos 6 meses)">
              <input className="input" name="salario" inputMode="decimal" defaultValue={sp.salario ?? ""} required />
            </Field>
            <Field label="Motivo de salida">
              <select className="input" name="causa" defaultValue={sp.causa ?? "sin"}>
                <option value="sin">Despido sin justa causa (o causa ajena al trabajador)</option>
                <option value="justa">Renuncia o despido con justa causa</option>
              </select>
            </Field>
            <Field label="¿Se dio el preaviso trabajado?">
              <select className="input" name="preaviso" defaultValue={sp.preaviso ?? "no"}>
                <option value="no">No (se paga)</option>
                <option value="si">Sí</option>
              </select>
            </Field>
            <Field label="Días de vacaciones pendientes" hint="Vacío: se estima 1 día por mes desde el último aniversario">
              <input className="input" name="vacaciones" inputMode="decimal" defaultValue={sp.vacaciones ?? ""} />
            </Field>
            <Field label="Salarios desde el 1 de diciembre (aguinaldo)" hint="Vacío: se estima con el promedio" className="sm:col-span-2">
              <input className="input" name="aguinaldo" inputMode="decimal" defaultValue={sp.aguinaldo ?? ""} />
            </Field>
            <div className="sm:col-span-2">
              <button className="btn-primary">Calcular liquidación</button>
            </div>
          </form>
          {settlementError && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{settlementError}</p>}
          {settlement && (<ResultBox ctx={rctx} title="Liquidación laboral">
            <div className="mt-5" aria-live="polite">
              <p className="text-sm text-ink-700">
                Antigüedad: <strong>{settlement.years} años, {settlement.months} meses y {settlement.days} días</strong> · Salario diario: <strong>{colones(settlement.dailySalary)}</strong>
              </p>
              <table className="table mt-3">
                <tbody>
                  {settlement.lines.map((l) => (
                    <tr key={l.concept}>
                      <td>
                        <span className="font-medium">{l.concept}</span>
                        {l.days !== null && <span className="text-ink-500"> · {String(l.days).replace(".", ",")} días</span>}
                        <span className="block text-xs text-ink-500">{l.basis}</span>
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">{colones(l.amount)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold">Total estimado</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">{colones(settlement.total)}</td>
                  </tr>
                </tbody>
              </table>
              <ul className="mt-2 list-disc pl-5 text-xs text-ink-500">
                {settlement.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs">
                <Link className="link" href="/normativa/ley-2?q=28 y 29">
                  Ver los artículos 28 y 29 del Código de Trabajo
                </Link>
              </p>
            </div>
          </ResultBox>
)}
        </section>
        )}

        {only === "plazo" && (
        <section id="plazo" className="card card-pad">
          <h2 className="mb-1 font-serif text-lg font-semibold">Vencimiento de un plazo procesal</h2>
          <p className="mb-4 text-sm text-ink-600">Según el art. 30.5 del Código Procesal Civil: corre desde el día hábil siguiente a la notificación; por días, solo hábiles; por meses o años, de fecha a fecha; si vence en día inhábil, pasa al siguiente hábil. Con los feriados de Costa Rica.</p>
          <form className="grid gap-3 sm:grid-cols-3" action="/herramientas">
            <input type="hidden" name="calc" value="plazo" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
            <Field label="Notificado el">
              <input className="input" type="date" name="notificado" defaultValue={sp.notificado ?? today} required />
            </Field>
            <Field label="Plazo">
              <input className="input" name="cantidad" inputMode="numeric" defaultValue={sp.cantidad ?? "3"} required />
            </Field>
            <Field label="En">
              <select className="input" name="unidad" defaultValue={sp.unidad ?? "dias"}>
                <option value="dias">días hábiles</option>
                <option value="meses">meses</option>
                <option value="anos">años</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-3">
              <input type="checkbox" name="cierre" value="si" defaultChecked={sp.cierre === "si"} />
              Excluir el cierre colectivo de fin de año del Poder Judicial (24 dic – 2 ene, orientativo)
            </label>
            <div className="sm:col-span-3">
              <button className="btn-primary">Calcular vencimiento</button>
            </div>
          </form>
          <p className="mt-2 text-xs text-ink-500">
            Penal (CPP, mismo cómputo: desde el día siguiente a la notificación y solo días hábiles, art. 167): revocatoria 3 días (art. 450) · apelación de resoluciones dictadas por escrito 3 (art. 453; si se dictó en audiencia, se apela en ella) · apelación de sentencia 15 (art. 460) · casación 15 (art. 469).
          </p>
          <p className="mt-2 text-xs text-ink-500">Plazos frecuentes (CPC): revocatoria 3 días (art. 66.1) · apelación de autos 3 y de sentencias 5 (art. 67) · casación 15 (art. 69.3) · contestar ordinario 30 (art. 102.1) · sumario 5 (art. 103.2) · monitorio 5 (art. 110.2).</p>
          {deadlineError && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{deadlineError}</p>}
          {deadline && (<ResultBox ctx={rctx} due={deadline.due ?? undefined} title="Vencimiento del plazo">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                Vence el <strong>{formatDate(deadline.due)}</strong>
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-600">
                {deadline.explanation.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              {deadline.skipped.some((d) => holidayName(d)) && (
                <p className="mt-2 text-xs text-ink-500">
                  Feriados en el camino:{" "}
                  {deadline.skipped
                    .filter((d) => holidayName(d))
                    .map((d) => `${formatDate(d)} (${holidayName(d)})`)
                    .join(", ")}
                </p>
              )}
            </div>
          </ResultBox>
)}
        </section>
        )}

        {only === "civil" && (
        <section id="civil" className="card card-pad">
          <h2 className="mb-1 font-serif text-lg font-semibold">Civil y constitucional</h2>
          <p className="mb-4 text-sm text-ink-600">Prescripción de acciones civiles (Código Civil, arts. 868 a 880) y plazo del recurso de amparo (Ley de la Jurisdicción Constitucional, art. 35).</p>
          <div className="grid gap-6 lg:grid-cols-2">
            <form className="grid content-start gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="prescripcion_civil" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">Prescripción civil</p>
              <Field label="Tipo de crédito o acción" className="sm:col-span-2">
                <select className="input" name="credito" defaultValue={sp.credito ?? "general"}>
                  {Object.entries(CIVIL_CLAIMS).map(([k, c]) => (
                    <option key={k} value={k}>
                      {c.label} — {c.years} {c.years === 1 ? "año" : "años"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Exigible desde">
                <input className="input" type="date" name="exigible" defaultValue={sp.exigible ?? ""} required />
              </Field>
              <Field label="Última interrupción (si la hubo)" hint="Reconocimiento, notificación de la demanda, embargo o gestión de cobro">
                <input className="input" type="date" name="interrupcion_civil" defaultValue={sp.interrupcion_civil ?? ""} />
              </Field>
              <div className="sm:col-span-2">
                <button className="btn-primary">Calcular prescripción</button>
              </div>
            </form>
            <form className="grid content-start gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="amparo" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">Recurso de amparo</p>
              <Field label="Cese de los efectos de la violación" hint="O fecha de la noticia, si el derecho es patrimonial" className="sm:col-span-2">
                <input className="input" type="date" name="desde_amparo" defaultValue={sp.desde_amparo ?? ""} required />
              </Field>
              <label className="flex items-center gap-2 text-sm text-ink-700 sm:col-span-2">
                <input type="checkbox" name="patrimonial" value="si" defaultChecked={sp.patrimonial === "si"} />
                Derecho puramente patrimonial o que se puede consentir
              </label>
              <div className="sm:col-span-2">
                <button className="btn-secondary">Calcular plazo del amparo</button>
              </div>
            </form>
          </div>
          {civilError && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{civilError}</p>}
          {civil && (<ResultBox ctx={rctx} due={civil.due ?? undefined} title="Prescripción civil">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                Prescribe el <strong>{formatDate(civil.due)}</strong> ({civil.years} {civil.years === 1 ? "año" : "años"} desde el {formatDate(civil.start)})
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-600">
                {civil.steps.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          </ResultBox>
)}
          {amparoRes && (<ResultBox ctx={rctx} due={amparoRes.due ?? undefined} title="Último día para el recurso de amparo">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                Último día: <strong>{formatDate(amparoRes.due)}</strong>
              </p>
              <p className="mt-1 text-sm text-ink-600">{amparoRes.rule}</p>
            </div>
          </ResultBox>
)}
        </section>
        )}

        {only === "familia" && (
        <section id="familia" className="card card-pad">
          <h2 className="mb-1 font-serif text-lg font-semibold">Familia: pensión alimentaria y plazos</h2>
          <p className="mb-4 text-sm text-ink-600">
            Según el Código de Familia y el Código Procesal de Familia (vigente desde el 1 de octubre de 2024; la Ley de Pensiones Alimentarias 7654 está derogada).
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            <form className="grid content-start gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="pension" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">Pensión alimentaria</p>
              <Field label="Cuota mensual (₡)">
                <input className="input" name="cuota" inputMode="decimal" defaultValue={sp.cuota ?? ""} required />
              </Field>
              <Field label="Cuotas adeudadas (meses)" hint="Para el apremio corporal">
                <input className="input" name="adeudadas" inputMode="numeric" defaultValue={sp.adeudadas ?? ""} />
              </Field>
              <Field label="Orden de apremio n.°" hint="1.ª, 2.ª, 3.ª o siguientes">
                <input className="input" name="orden" inputMode="numeric" defaultValue={sp.orden ?? "1"} />
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-ink-700">
                <input type="checkbox" name="escolar" value="si" defaultChecked={sp.escolar === "si"} />
                Incluye salario escolar
              </label>
              <div className="sm:col-span-2">
                <button className="btn-primary">Calcular pensión</button>
              </div>
            </form>
            <form className="grid content-start gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="familia_plazo" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">Plazos de familia</p>
              <Field label="Plazo">
                <select className="input" name="tipo" defaultValue={sp.tipo === "convenio" ? "convenio" : "union"}>
                  <option value="union">Reconocimiento de unión de hecho (caducidad)</option>
                  <option value="convenio">Presentar el convenio de divorcio al juzgado</option>
                </select>
              </Field>
              <Field label="Desde" hint="Ruptura o muerte del conviviente · fecha de la escritura del convenio">
                <input className="input" type="date" name="desde" defaultValue={sp.desde ?? ""} required />
              </Field>
              <div className="sm:col-span-2">
                <button className="btn-secondary">Calcular plazo</button>
              </div>
            </form>
          </div>
          {familyError && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{familyError}</p>}
          {pension && (<ResultBox ctx={rctx} title="Pensión alimentaria">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                En un año: <strong>{formatMoney(pension.totalCents)}</strong>
              </p>
              <p className="text-sm text-ink-600">
                12 cuotas {formatMoney(pension.ordinaryCents)} · aguinaldo {formatMoney(pension.aguinaldoCents)}
                {pension.escolarCents ? ` · salario escolar ${formatMoney(pension.escolarCents)}` : ""}
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-600">
                {pension.notes.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              {arrears && (
                <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <p>
                    Adeudado: <strong>{formatMoney(arrears.owedCents)}</strong> · con apremio corporal: <strong>{formatMoney(arrears.apremioCents)}</strong>
                    {arrears.beyondApremioCents > 0 && <> · por otras vías: {formatMoney(arrears.beyondApremioCents)}</>}
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {arrears.notes.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </ResultBox>
)}
          {famDeadline && (<ResultBox ctx={rctx} due={famDeadline.due ?? undefined} title="Plazo de familia">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                Vence el <strong>{formatDate(famDeadline.due)}</strong>
              </p>
              <p className="mt-1 text-sm text-ink-600">{famDeadline.rule}</p>
            </div>
          </ResultBox>
)}
          <p className="mt-4 text-xs text-ink-500">
            Plazos procesales (CPF, días hábiles desde el día siguiente a la notificación a todas las partes, art. 73): revocatoria y apelación 3 días (arts. 99 y 100) · contestar la demanda del proceso resolutivo familiar 8 (art. 223) · oponerse a la sentencia anticipada de alimentos 5 (art. 271) · casación 10 (art. 107).
          </p>
        </section>
        )}

        {only === "prescripcion" && (
        <section id="prescripcion" className="card card-pad">
          <h2 className="mb-1 font-serif text-lg font-semibold">Prescripción penal</h2>
          <p className="mb-4 text-sm text-ink-600">
            De la acción penal (Código Procesal Penal, arts. 31 a 34) y de la pena impuesta (Código Penal, arts. 84 a 86), según el texto vigente en SINALEVI. Orientativo: verifica las suspensiones del caso.
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            <form className="grid gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="prescripcion" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">De la acción penal</p>
              <Field label="Tipo de delito" className="sm:col-span-2">
                <select className="input" name="tipo" defaultValue={sp.tipo ?? "prision"}>
                  {Object.entries(PENALTY_KIND_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Máximo de la pena de prisión (años)" hint="El máximo del tipo penal, p. ej. robo simple: 3">
                <input className="input" name="maximo" inputMode="decimal" defaultValue={sp.maximo ?? ""} />
              </Field>
              <Field label="Fecha del hecho" hint="Consumación, último acto o cese">
                <input className="input" type="date" name="hecho" defaultValue={sp.hecho ?? ""} required />
              </Field>
              <Field label="Víctima menor: cumple 18 el" hint="Solo si la víctima era menor de edad">
                <input className="input" type="date" name="mayoria" defaultValue={sp.mayoria ?? ""} />
              </Field>
              <Field label="Último acto interruptor (si lo hay)" hint="Indagatoria, querella, audiencia preliminar, señalamiento de debate, sentencia (art. 33)">
                <input className="input" type="date" name="interrupcion" defaultValue={sp.interrupcion ?? ""} />
              </Field>
              <div className="sm:col-span-2">
                <button className="btn-primary">Calcular prescripción</button>
              </div>
            </form>
            <form className="grid content-start gap-3 sm:grid-cols-2" action="/herramientas">
              <input type="hidden" name="calc" value="pena" />
            {exp && <input type="hidden" name="expediente" value={exp.id} />}
              <p className="label sm:col-span-2">De la pena impuesta</p>
              <Field label="Clase de pena">
                <select className="input" name="clase" defaultValue={sp.clase ?? "prision"}>
                  <option value="prision">Prisión, extrañamiento o inhabilitación</option>
                  <option value="multa">Días multa (delito)</option>
                  <option value="contravencion">Contravención</option>
                </select>
              </Field>
              <Field label="Pena impuesta (años)">
                <input className="input" name="condena" inputMode="decimal" defaultValue={sp.condena ?? ""} />
              </Field>
              <Field label="Sentencia firme el" className="sm:col-span-2">
                <input className="input" type="date" name="firme" defaultValue={sp.firme ?? ""} required />
              </Field>
              <div className="sm:col-span-2">
                <button className="btn-secondary">Calcular prescripción de la pena</button>
              </div>
            </form>
          </div>
          {prescriptionError && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{prescriptionError}</p>}
          {prescription && (<ResultBox ctx={rctx} due={prescription.dueAfterInterruption ?? prescription.due ?? undefined} title="Prescripción de la acción penal">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                {prescription.dueAfterInterruption ? (
                  <>
                    Con la última interrupción, prescribe el <strong>{formatDate(prescription.dueAfterInterruption)}</strong>
                    <span className="block text-sm text-ink-500">Sin procedimiento iniciado habría prescrito el {formatDate(prescription.due)}.</span>
                  </>
                ) : (
                  <>
                    Prescribe el <strong>{formatDate(prescription.due)}</strong> (plazo de {fmtYears(prescription.years)} desde el {formatDate(prescription.start)})
                  </>
                )}
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-600">
                {prescription.steps.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          </ResultBox>
)}
          {penalty && (<ResultBox ctx={rctx} due={penalty.due ?? undefined} title="Prescripción de la pena">
            <div className="mt-5" aria-live="polite">
              <p className="text-lg">
                La pena prescribe el <strong>{formatDate(penalty.due)}</strong>
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-600">
                <li>{penalty.rule}</li>
                <li>{penalty.from}</li>
              </ul>
            </div>
          </ResultBox>
)}
        </section>
        )}

        <OtherAreaTools sp={sp} today={today} only={only} rctx={rctx} expId={exp?.id} />
      </div>
    </>
  );
}
