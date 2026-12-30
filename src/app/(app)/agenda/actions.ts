"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gt, gte, lt, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { events, timeEntries } from "@/db/schema";
import { firstZodError, intOrNull, optStr, str, type ActionState } from "@/lib/actions";
import { canUserIdAccessMatter, matterAccessSql } from "@/lib/access";
import { canWriteEvent, canWriteMatterOrNone, getWritableMatter, canActOnEvent } from "@/lib/matter-write";
import { postponeTarget } from "@/lib/deadlines";
import { todayISO } from "@/lib/dates";
import { eventKindLabels } from "@/lib/labels";
import { formatDuration, parseDurationToMinutes } from "@/lib/money";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-redirect";
import { overlaps, safeMeetingUrl } from "@/lib/hearings";
import { isTaskPriority, statusPatch } from "@/lib/tasks";
import { notifyTaskAssigned } from "@/lib/task-mail";

const taskPriorityFrom = (f: FormData) => { const v = String(f.get("priority") ?? ""); return isTaskPriority(v) ? v : "normal"; };
import { asSessionActor, asActor } from "@/lib/data-audit";
import { offerUndo } from "@/lib/trash";
import { pickHourlyRate } from "@/lib/rates";
import { clientRateOf } from "@/lib/rates-db";
import { expandSeries, isRepeatRule, MAX_OCCURRENCES } from "@/lib/recurrence";
import { isSaneISODate } from "@/lib/date-limits";

const inEventRange = (d: Date) => d.getTime() >= new Date("2000-01-01T00:00:00").getTime() && d.getTime() <= new Date("2100-12-31T23:59:59").getTime();

const eventSchema = z
  .object({
    title: z.string().min(3, "El título es obligatorio (mínimo 3 caracteres)").max(250, "El título no puede pasar de 250 caracteres"),
    kind: z.enum(["audiencia", "plazo", "reunion", "tarea"]),
    startsAt: z.date({ error: "La fecha y hora de inicio no son válidas" }).refine(inEventRange, "La fecha del evento debe estar entre 2000 y 2100"),
    endsAt: z.date().nullable().refine((d) => !d || inEventRange(d), "La fecha de fin debe estar entre 2000 y 2100"),
    matterId: z.number().int().positive().nullable(),
    assignedId: z.number().int().positive().nullable(),
    location: z.string().max(250).nullable(),
    notes: z.string().max(5000).nullable(),
    hearingType: z.string().max(120).nullable(),
    hearingMode: z.enum(["presencial", "virtual", "mixta"]).nullable(),
    meetingUrl: z.string().max(1000).nullable(),
  })
  .refine((v) => !v.endsAt || v.endsAt >= v.startsAt, {
    message: "La hora de fin no puede ser anterior al inicio",
    path: ["endsAt"],
  });

function parseDateTime(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const d = new Date(value); // se interpreta en la zona horaria del despacho (ver instrumentation.ts)
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function parseEvent(formData: FormData) {
  const endsRaw = str(formData, "endsAt");
  const isHearing = str(formData, "kind") === "audiencia";
  const rawUrl = optStr(formData, "meetingUrl");
  const meetingUrl = isHearing ? safeMeetingUrl(rawUrl) : null;
  if (isHearing && rawUrl && !meetingUrl) {
    return { success: false as const, error: new z.ZodError([{ code: "custom", path: ["meetingUrl"], message: "El enlace de la sala virtual debe empezar por https://", input: rawUrl }]) };
  }
  return eventSchema.safeParse({
    hearingType: isHearing ? optStr(formData, "hearingType") : null,
    hearingMode: isHearing ? optStr(formData, "hearingMode") : null,
    meetingUrl,
    title: str(formData, "title"),
    kind: str(formData, "kind"),
    startsAt: parseDateTime(str(formData, "startsAt")),
    endsAt: endsRaw ? (parseDateTime(endsRaw) ?? new Date(NaN)) : null,
    matterId: intOrNull(formData, "matterId"),
    assignedId: intOrNull(formData, "assignedId"),
    location: optStr(formData, "location"),
    notes: optStr(formData, "notes"),
  });
}

/** El evento solo puede vincularse a un expediente que veas, y asignarse a alguien que también lo vea. */
async function checkEventAccess(
  user: Parameters<typeof canWriteMatterOrNone>[0],
  matterId: number | null,
  assignedId: number | null,
): Promise<string | null> {
  if (!(await canWriteMatterOrNone(user, matterId))) return ACCESS_DENIED;
  if (matterId !== null && assignedId !== null && assignedId !== user.id && !(await canUserIdAccessMatter(assignedId, matterId))) {
    return "La persona asignada no tiene acceso a ese expediente.";
  }
  return null;
}

/**
 * Choque de audiencias: la misma persona no puede estar en dos audiencias a la vez. Devuelve un aviso,
 * salvo que se haya marcado «guardar aunque choque».
 */
async function hearingClash(data: { kind: string; assignedId: number | null; startsAt: Date; endsAt: Date | null }, formData: FormData, exceptId?: number): Promise<string | null> {
  if (data.kind !== "audiencia" || !data.assignedId || formData.get("ignorarChoque") === "on") return null;
  const dayStart = new Date(data.startsAt.getTime() - 24 * 3600_000);
  const dayEnd = new Date(data.startsAt.getTime() + 24 * 3600_000);
  const others = await db
    .select({ id: events.id, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt })
    .from(events)
    .where(and(eq(events.kind, "audiencia"), eq(events.assignedId, data.assignedId), eq(events.completed, false), gte(events.startsAt, dayStart), lt(events.startsAt, dayEnd), exceptId ? ne(events.id, exceptId) : undefined));
  const clash = others.find((o) => overlaps(o, data));
  if (!clash) return null;
  const hhmm = clash.startsAt.toLocaleTimeString("es-CR", { hour: "2-digit", minute: "2-digit" });
  return `Choque de horario: la persona responsable ya tiene «${clash.title}» a las ${hhmm} ese día. Cambia la hora o el responsable, o marca «Guardar aunque choque».`;
}

function revalidateAgenda(matterId?: number | null) {
  revalidatePath("/agenda");
  revalidatePath("/");
  if (matterId) revalidatePath(`/expedientes/${matterId}`);
}

export async function createEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseEvent(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };
  const denied = await checkEventAccess(user, parsed.data.matterId, parsed.data.assignedId);
  if (denied) return { error: denied };
  const clash = await hearingClash(parsed.data, formData);
  if (clash) return { error: clash };

  const repeat = str(formData, "repeat");
  if (isRepeatRule(repeat)) {
    const countRaw = intOrNull(formData, "repeatCount");
    const until = optStr(formData, "repeatUntil");
    if (!countRaw && !until) return { error: "Indica cuántas veces se repite o hasta qué fecha." };
    if (countRaw !== null && (countRaw < 2 || countRaw > MAX_OCCURRENCES)) return { error: `Las repeticiones deben ser entre 2 y ${MAX_OCCURRENCES}.` };
    if (until && !isSaneISODate(until)) return { error: "La fecha final de la repetición no es válida." };
    if (until && new Date(`${until}T23:59:59`) < parsed.data.startsAt) return { error: "La fecha final de la repetición es anterior al inicio del evento." };
    const { dates, truncated } = expandSeries(parsed.data.startsAt, repeat, { count: countRaw, until });
    const inRange = dates.filter(inEventRange);
    if (inRange.length < 2) return { error: "Con esas fechas la serie queda en un solo evento. Revisa la repetición." };
    const durationMs = parsed.data.endsAt ? parsed.data.endsAt.getTime() - parsed.data.startsAt.getTime() : null;
    // Una audiencia no puede chocar con otra de la misma persona en ninguna de las fechas de la serie.
    if (parsed.data.kind === "audiencia") {
      for (const d of inRange.slice(1)) {
        const c = await hearingClash({ ...parsed.data, startsAt: d, endsAt: durationMs === null ? null : new Date(d.getTime() + durationMs) }, formData);
        if (c) return { error: `${c} (en la repetición del ${d.toLocaleDateString("es-CR")})` };
      }
    }
    const seriesId = randomUUID();
    const rows = inRange.map((d) => ({
      ...parsed.data,
      startsAt: d,
      endsAt: durationMs === null ? null : new Date(d.getTime() + durationMs),
      createdById: user.id,
      priority: taskPriorityFrom(formData),
      seriesId,
    }));
    const ids = await db.insert(events).values(rows).returning({ id: events.id });
    if (parsed.data.assignedId && parsed.data.assignedId !== user.id) await notifyTaskAssigned(ids[0].id, user);
    revalidateAgenda(parsed.data.matterId);
    const back = safeNext(str(formData, "returnTo"), "/agenda");
    redirect(`${back}${back.includes("?") ? "&" : "?"}serie=${inRange.length}${truncated ? "t" : ""}`);
  }

  const [created] = await db.insert(events).values({ ...parsed.data, createdById: user.id, priority: taskPriorityFrom(formData) }).returning({ id: events.id });
  if (parsed.data.assignedId && parsed.data.assignedId !== user.id) await notifyTaskAssigned(created.id, user);
  revalidateAgenda(parsed.data.matterId);
  redirect(safeNext(str(formData, "returnTo"), "/agenda"));
}

export async function updateEventAction(
  id: number,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (!(await canWriteEvent(user, id))) return { error: ACCESS_DENIED };
  const parsed = parseEvent(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };
  const denied = await checkEventAccess(user, parsed.data.matterId, parsed.data.assignedId);
  if (denied) return { error: denied };
  const clash = await hearingClash(parsed.data, formData, id);
  if (clash) return { error: clash };

  const [before] = await db.select({ assignedId: events.assignedId, seriesId: events.seriesId, startsAt: events.startsAt }).from(events).where(eq(events.id, id));
  await asSessionActor(async (tx) => {
    await tx.update(events).set({ ...parsed.data, priority: taskPriorityFrom(formData) }).where(eq(events.id, id));
    // «Aplicar a los siguientes de la serie»: cambia el contenido (no las fechas) de los eventos posteriores que no están hechos.
    if (before?.seriesId && formData.get("aplicarSerie") === "on") {
      const { startsAt: _s, endsAt: _e, ...shared } = parsed.data;
      void _s; void _e;
      await tx.update(events).set({ ...shared, priority: taskPriorityFrom(formData) })
        .where(and(eq(events.seriesId, before.seriesId), gt(events.startsAt, before.startsAt), eq(events.completed, false), matterAccessSql(user, events.matterId, { orNone: true })));
    }
  });
  if (parsed.data.assignedId && parsed.data.assignedId !== before?.assignedId && parsed.data.assignedId !== user.id) await notifyTaskAssigned(id, user);
  revalidateAgenda(parsed.data.matterId);
  redirect(safeNext(str(formData, "returnTo"), "/agenda"));
}

export async function toggleEventAction(id: number) {
  const user = await requireUser();
  if (!(await canActOnEvent(user, id))) return;
  const [ev] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!ev) return;
  await asSessionActor((tx) => tx.update(events).set(statusPatch(ev.completed ? "pendiente" : "hecha", new Date())).where(eq(events.id, id)));
  revalidateAgenda(ev.matterId);
}

export async function deleteEventAction(id: number) {
  const user = await requireUser();
  if (!(await canWriteEvent(user, id))) return;
  const [ev] = await asActor(user.id, (tx) => tx.delete(events).where(eq(events.id, id)).returning({ matterId: events.matterId }));
  if (ev) await offerUndo(user.id, "events", id);
  revalidateAgenda(ev?.matterId);
}

/** Borra este evento y los siguientes de su serie que aún no están hechos (los anteriores y los hechos se conservan). */
export async function deleteSeriesFromAction(id: number) {
  const user = await requireUser();
  if (!(await canWriteEvent(user, id))) return;
  // Las fechas de la serie que se movieron a un expediente que no ves no se tocan (ni al editar ni al borrar).
  const [ev] = await db.select({ seriesId: events.seriesId, startsAt: events.startsAt, matterId: events.matterId }).from(events).where(eq(events.id, id)).limit(1);
  if (!ev) return;
  if (!ev.seriesId) { await deleteEventAction(id); return; }
  await asActor(user.id, (tx) =>
    tx.delete(events).where(and(eq(events.seriesId, ev.seriesId!), gte(events.startsAt, ev.startsAt), eq(events.completed, false), matterAccessSql(user, events.matterId, { orNone: true }))),
  );
  revalidateAgenda(ev.matterId);
}

/** «Posponer a mañana» desde el panel o la agenda: solo tareas y reuniones (ver postponeTarget). */
export async function postponeEventAction(id: number): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  if (!(await canWriteEvent(user, id))) return { error: ACCESS_DENIED };
  const [ev] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!ev || ev.completed) return { error: "Este evento ya no está pendiente." };
  const next = postponeTarget(ev.kind, ev.startsAt, ev.endsAt, 1);
  if (!next) return { error: "Los plazos y las audiencias no se posponen; edítalos si cambió la fecha." };
  await asSessionActor((tx) => tx.update(events).set(next).where(eq(events.id, id)));
  revalidateAgenda(ev.matterId);
  return { ok: "Pospuesto a mañana." };
}

/**
 * «¿Cuánto tiempo te llevó?» al completar un plazo o una tarea: registra las horas en el expediente del
 * evento, con el título del evento como descripción y la tarifa que corresponda (la del expediente si cobra
 * por horas; si no, la del abogado).
 */
export async function logEventTimeAction(id: number, duration: string): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  if (!(await canWriteEvent(user, id))) return { error: ACCESS_DENIED };
  const [ev] = await db.select({ matterId: events.matterId, title: events.title, kind: events.kind }).from(events).where(eq(events.id, id)).limit(1);
  if (!ev?.matterId) return { error: "Este evento no está ligado a un expediente." };
  const matter = await getWritableMatter(user, ev.matterId);
  if (!matter) return { error: ACCESS_DENIED };
  const minutes = parseDurationToMinutes(String(duration ?? ""));
  if (minutes === null || minutes < 1 || minutes > 24 * 60) return { error: "Duración no válida. Usa 30m, 1:30 o 1,5 (horas)." };
  const rateCents = pickHourlyRate({ matterBillingType: matter.billingType, matterRateCents: matter.hourlyRateCents, clientRateCents: await clientRateOf(matter.clientId), userRateCents: user.hourlyRateCents }).cents;
  const description = `${eventKindLabels[ev.kind] ?? "Evento"}: ${ev.title}`.slice(0, 1000);
  await db.insert(timeEntries).values({ matterId: ev.matterId, userId: user.id, workedOn: todayISO(), minutes, description, rateCents, billable: true });
  revalidatePath("/horas");
  revalidateAgenda(ev.matterId);
  return { ok: `Registrado: ${formatDuration(minutes)} en ${matter.number}.` };
}
