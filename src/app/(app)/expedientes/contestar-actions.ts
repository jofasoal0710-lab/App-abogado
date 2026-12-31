"use server";

import { str } from "@/lib/actions";
import { isDeadlineBase } from "@/lib/date-limits";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { demandAnalyses, documents, events, matters, writings } from "@/db/schema";
import type { ActionState } from "@/lib/actions";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { procedureDeadline } from "@/lib/calculators";
import { stampSessionActor } from "@/lib/data-audit";
import { PROCESSES, analyzeDemand, answerValues, sanitizeAnswers, type DemandAnalysis, type FactAnswer } from "@/lib/demand-analysis";
import { counterclaimValues, sanitizeCounterclaim } from "@/lib/demand-counterclaim";
import { STANCE_TO_ANSWER, type ClientStance } from "@/lib/demand-client-answers";
import { extractStoredText } from "@/lib/demand-db";
import { BLANK, cleanValues, initialValues } from "@/lib/forms/engine";
import { getTemplate } from "@/lib/forms/templates";
import { autoValues, snapshotWriting } from "@/lib/writings";

/** «PROCESO: ABREVIADO DE DIVORCIO» del encabezado → «Abreviado de divorcio». */
function processLine(text: string): string | null {
  const m = /^\s*(?:tipo\s+de\s+)?proceso\s*:\s*(.{4,80})$/im.exec(text.split("\n").slice(0, 25).join("\n"));
  if (!m) return null;
  const t = m[1].trim().replace(/[.\s]+$/, "").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** La demanda analizada, solo si se tiene acceso a su expediente. */
async function loadAnalysis(id: number) {
  const user = await requireUser();
  const [row] = await db.select().from(demandAnalyses).where(eq(demandAnalyses.id, id));
  if (!row) return null;
  const matter = await getWritableMatter(user, row.matterId);
  if (!matter) return null;
  return { user, row, matter, analysis: row.analysis as DemandAnalysis };
}

/** Lee la demanda (documento del expediente o texto pegado), la analiza y abre la mesa de trabajo. */
export async function startDemandAnalysisAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) return { error: ACCESS_DENIED };
  const pasted = str(formData, "text");
  const documentId = Number(formData.get("documentId")) || null;
  let text: string;
  let sourceName: string;
  if (pasted) {
    if (pasted.split(/\s+/).length < 40) return { error: "El texto pegado es demasiado corto para ser una demanda." };
    text = pasted.slice(0, 400_000);
    sourceName = "Texto pegado";
  } else if (documentId) {
    const [doc] = await db.select().from(documents).where(and(eq(documents.id, documentId), eq(documents.matterId, matterId)));
    if (!doc) return { error: "Ese documento no es de este expediente." };
    const r = await extractStoredText(doc.storageKey, doc.mimeType);
    if (!r.ok) return { error: r.error };
    text = r.text;
    sourceName = doc.name;
  } else {
    return { error: "Elige el documento de la demanda o pega su texto." };
  }
  const analysis = analyzeDemand(text);
  const [row] = await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    return tx
      .insert(demandAnalyses)
      .values({ matterId, documentId: pasted ? null : documentId, sourceName, text, analysis, answers: { process: analysis.process }, createdById: user.id })
      .returning({ id: demandAnalyses.id });
  });
  revalidatePath(`/expedientes/${matterId}/contestar`);
  redirect(`/expedientes/${matterId}/contestar/${row.id}`);
}

/** Guarda las respuestas (se llama sola mientras se trabaja, y al pulsar «Guardar»). */
export async function saveDemandAnswersAction(id: number, json: string): Promise<{ ok: boolean; error?: string; savedAt?: string }> {
  const ctx = await loadAnalysis(id);
  if (!ctx) return { ok: false, error: ACCESS_DENIED };
  if (json.length > 600_000) return { ok: false, error: "Demasiado texto." };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: "Datos no válidos." };
  }
  const answers = sanitizeAnswers(raw, ctx.analysis);
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(demandAnalyses).set({ answers, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  return { ok: true, savedAt: new Date().toISOString() };
}

/** Redacta la contestación con el formulario «Contestación de demanda» y la abre (se puede corregir, imprimir y descargar). */
export async function generateAnswerWritingAction(id: number) {
  const ctx = await loadAnalysis(id);
  if (!ctx) redirect("/expedientes");
  const { user, row, matter, analysis } = ctx;
  const tpl = getTemplate("contestacion-demanda")!;
  const answers = sanitizeAnswers(row.answers, analysis);
  const auto = await autoValues(user, matter.id);
  const base = initialValues(tpl, auto);
  const fromDemand = answerValues(analysis, answers);
  const values = cleanValues(tpl, {
    ...base,
    juzgado: base.juzgado || analysis.court || "",
    // Sin número aún («por asignar»): queda la línea en blanco para completarla, y sale en la lista de pendientes.
    expediente: base.expediente || analysis.caseNumber || BLANK,
    contraparte: analysis.plaintiffs.join(" y ") || base.contraparte || "",
    ...fromDemand,
    // El tipo de proceso tal como lo nombra la demanda («PROCESO: ABREVIADO DE DIVORCIO»), si lo indica.
    ...(processLine(row.text) ? { tipoProceso: processLine(row.text)! } : {}),
    derecho: fromDemand.derecho || base.derecho || "",
    // Contrademanda (solo si se activó): hechos, pretensiones, estimación y prueba que la abogada dejó guardados.
    ...counterclaimValues(sanitizeCounterclaim(row.counterclaim)),
  });
  // Con contrademanda, la petitoria también pide acogerla (si no, el escrito se contradiría a sí mismo).
  if (Object.keys(counterclaimValues(sanitizeCounterclaim(row.counterclaim))).length) {
    values.petitoria = [values.petitoria, "Que se acoja la contrademanda y se condene a la parte actora-reconvenida en los términos pedidos."].filter(Boolean).join("\n");
  }
  const title = `Contestación de demanda${analysis.plaintiffs[0] ? ` de ${analysis.plaintiffs[0]}` : ""}`.slice(0, 200);
  const writingId = await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    if (row.writingId) {
      await snapshotWriting(tx, row.writingId, user.id, "contestacion");
      const updated = await tx.update(writings).set({ values, title, updatedAt: new Date() }).where(and(eq(writings.id, row.writingId), eq(writings.matterId, matter.id))).returning({ id: writings.id });
      if (updated.length) return updated[0].id;
    }
    const [w] = await tx.insert(writings).values({ matterId: matter.id, templateKey: tpl.key, kind: tpl.kind, title, values, createdById: user.id }).returning({ id: writings.id });
    await tx.update(demandAnalyses).set({ writingId: w.id, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
    return w.id;
  });
  revalidatePath(`/expedientes/${matter.id}`);
  redirect(`/escritos/${writingId}?creado=1`);
}

/** Añade (o mueve) el plazo para contestar en el Control de plazos, calculado en días hábiles. */
export async function addAnswerDeadlineAction(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await loadAnalysis(id);
  if (!ctx) return { error: ACCESS_DENIED };
  const { user, row, matter, analysis } = ctx;
  const notified = String(formData.get("notifiedOn") ?? "");
  if (!isDeadlineBase(notified)) return { error: "Indica la fecha de la notificación (entre 1990 y 2090)." };
  const answers = sanitizeAnswers({ ...(row.answers as object), notifiedOn: notified }, analysis);
  const proc = PROCESSES[answers.process ?? analysis.process];
  const due = procedureDeadline({ notified, amount: proc.days, unit: "dias" }).due;
  const startsAt = new Date(`${due}T16:00:00`);
  const title = `Vence el plazo para ${proc.toDo ?? "contestar la demanda"} (${proc.ref})`;
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    let eventId = row.eventId;
    if (eventId) {
      const upd = await tx.update(events).set({ startsAt, title }).where(and(eq(events.id, eventId), eq(events.matterId, matter.id))).returning({ id: events.id });
      if (!upd.length) eventId = null;
    }
    if (!eventId) {
      const [e] = await tx
        .insert(events)
        .values({ matterId: matter.id, kind: "plazo", title, startsAt, notes: `${proc.label}: ${proc.days} días hábiles desde el día hábil siguiente a la notificación (${notified}). Calculado por la app; confírmalo con la resolución de traslado.`, assignedId: matter.responsibleId ?? user.id, priority: "alta", createdById: user.id })
        .returning({ id: events.id });
      eventId = e.id;
    }
    await tx.update(demandAnalyses).set({ eventId, answers, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  revalidatePath(`/expedientes/${matter.id}/contestar/${id}`);
  revalidatePath("/agenda");
  return { ok: `Plazo añadido al Control de plazos: vence el ${due.split("-").reverse().join("/")}.` };
}

/** Completa el expediente con lo que dice la demanda (juzgado, n.º de expediente judicial, parte contraria), sin pisar lo que ya tenga. */
export async function fillMatterFromDemandAction(id: number) {
  const ctx = await loadAnalysis(id);
  if (!ctx) return;
  const { matter, analysis } = ctx;
  const set: Partial<typeof matters.$inferInsert> = {};
  if (!matter.court && analysis.court) set.court = analysis.court.slice(0, 250);
  if (!matter.courtCaseNumber && analysis.caseNumber) set.courtCaseNumber = analysis.caseNumber;
  if (!matter.opposingParty && analysis.plaintiffs.length) set.opposingParty = analysis.plaintiffs.join(" y ").slice(0, 250);
  if (Object.keys(set).length) {
    await db.transaction(async (tx) => {
      await stampSessionActor(tx);
      await tx.update(matters).set(set).where(eq(matters.id, matter.id));
    });
  }
  revalidatePath(`/expedientes/${matter.id}`);
  revalidatePath(`/expedientes/${matter.id}/contestar/${id}`);
}

export async function deleteDemandAnalysisAction(id: number) {
  const ctx = await loadAnalysis(id);
  if (!ctx) return;
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.delete(demandAnalyses).where(eq(demandAnalyses.id, id));
  });
  revalidatePath(`/expedientes/${ctx.matter.id}/contestar`);
  redirect(`/expedientes/${ctx.matter.id}/contestar`);
}

/**
 * Vuelve a leer la demanda con el analizador actual (por ejemplo, tras una mejora de la lectura). Las respuestas
 * se conservan: van por número de hecho y de pretensión.
 */
export async function reanalyzeDemandAction(id: number): Promise<void> {
  const ctx = await loadAnalysis(id);
  if (!ctx) redirect("/expedientes");
  const analysis = analyzeDemand(ctx.row.text);
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(demandAnalyses).set({ analysis, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  revalidatePath(`/expedientes/${ctx.row.matterId}/contestar/${id}`);
}

/** Guarda la contrademanda (reconvención) para incluirla al redactar la contestación. */
export async function saveCounterclaimAction(id: number, json: string): Promise<{ ok: boolean; error?: string }> {
  const ctx = await loadAnalysis(id);
  if (!ctx) return { ok: false, error: ACCESS_DENIED };
  if (json.length > 80_000) return { ok: false, error: "Demasiado texto." };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: "Datos no válidos." };
  }
  const counterclaim = sanitizeCounterclaim(raw);
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(demandAnalyses).set({ counterclaim, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  return { ok: true };
}

/** Publica (o retira) en el portal del cliente la lista de preguntas por hecho. Exige que el expediente ya esté compartido con el cliente. */
export async function setShareWithClientAction(id: number, on: boolean): Promise<{ ok: boolean; error?: string }> {
  const ctx = await loadAnalysis(id);
  if (!ctx) return { ok: false, error: ACCESS_DENIED };
  if (on && !ctx.matter.portalShared) {
    return { ok: false, error: "Primero comparte el expediente con el cliente en su portal (pestaña «Portal» del expediente) y crea su enlace en la ficha del cliente." };
  }
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(demandAnalyses).set({ shareWithClient: on, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  revalidatePath(`/expedientes/${ctx.matter.id}/contestar/${id}`);
  return { ok: true };
}

/** Pasa la respuesta del cliente a la respuesta del hecho (sin pisar lo que la abogada ya escribió como explicación). */
export async function applyClientAnswerAction(id: number, factNumber: number): Promise<{ ok: boolean; error?: string }> {
  const ctx = await loadAnalysis(id);
  if (!ctx) return { ok: false, error: ACCESS_DENIED };
  const given = (ctx.row.clientAnswers as Record<string, { stance?: ClientStance; note?: string }> | null)?.[String(factNumber)];
  if (!given?.stance || !(given.stance in STANCE_TO_ANSWER)) return { ok: false, error: "El cliente no respondió ese hecho." };
  const answers = sanitizeAnswers(ctx.row.answers, ctx.analysis);
  const key = String(factNumber);
  const mapped: FactAnswer = STANCE_TO_ANSWER[given.stance];
  answers.facts[key] = { a: mapped, why: answers.facts[key]?.why?.trim() ? answers.facts[key].why : (given.note ?? "").slice(0, 2000) };
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(demandAnalyses).set({ answers, updatedAt: new Date() }).where(eq(demandAnalyses.id, id));
  });
  revalidatePath(`/expedientes/${ctx.matter.id}/contestar/${id}`);
  return { ok: true };
}
