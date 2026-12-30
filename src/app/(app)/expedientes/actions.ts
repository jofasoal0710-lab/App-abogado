"use server";

import { and, count, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { documents, feeServices, invoices, matterFeeStages, matterMembers, matterNotes, matters, noteMentions, users } from "@/db/schema";
import { mentionableUsers } from "@/lib/mentions";
import { replaceMatterStages } from "@/lib/tariff";
import { firstZodError, intOrNull, optStr, str, type ActionState } from "@/lib/actions";
import { getAccessibleClient } from "@/lib/access";
import { canWriteNote, getWritableMatter } from "@/lib/matter-write";
import { reassignLostAccessEvents } from "@/lib/access-effects";
import { logAccessChange } from "@/lib/access-log";
import { ACCESS_DENIED, CLIENT_ACCESS_DENIED, canManageMatterAccess, describeVisibility, minimumMatterVisibility } from "@/lib/access-rules";
import { requirePermission, requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { isSaneISODate } from "@/lib/date-limits";
import { parseMoneyToCents, parseRateToCents } from "@/lib/money";
import { nextMatterNumber } from "@/lib/matter-number";
import { deleteFile } from "@/lib/storage";
import { can } from "@/lib/permissions";
import { stampSessionActor, asSessionActor, asActor } from "@/lib/data-audit";
import { offerUndo } from "@/lib/trash";
import { closingBlockersFor } from "@/lib/matter-closing-guard";

const matterSchema = z
  .object({
    title: z.string().min(3, "El título es obligatorio (mínimo 3 caracteres)").max(250, "El título no puede pasar de 250 caracteres"),
    clientId: z.number({ error: "Selecciona un cliente" }).int().positive("Selecciona un cliente"),
    area: z.enum(["civil", "penal", "laboral", "mercantil", "familia", "administrativo", "fiscal", "inmobiliario", "otros"]),
    responsibleId: z.number().int().positive().nullable(),
    court: z.string().max(250, "El juzgado no puede pasar de 250 caracteres").nullable(),
    courtCaseNumber: z.string().max(100).nullable(),
    opposingParty: z.string().max(250, "La contraparte no puede pasar de 250 caracteres").nullable(),
    description: z.string().max(10000).nullable(),
    billingType: z.enum(["por_horas", "tarifa_fija"]),
    fixedFeeCents: z.number().int().nonnegative().nullable(),
    serviceId: z.number().int().positive().nullable(),
    feeBaseCents: z.number().int().nonnegative().nullable(),
    suggestedFeeCents: z.number().int().nonnegative().nullable(),
    hourlyRateCents: z.number().int().nonnegative().max(2_000_000_000).nullable(),
    openedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida")
      .refine((d) => isSaneISODate(d, "1980-01-01"), "La fecha de apertura debe estar entre 1980 y 2100"),
    visibility: z.enum(["abierto", "restringido", "confidencial"]).optional(),
  })
  .refine((v) => v.billingType !== "tarifa_fija" || (v.fixedFeeCents ?? 0) > 0, {
    message: "Indica los honorarios del proceso (monto total)",
    path: ["fixedFeeCents"],
  });

function parseMatter(formData: FormData) {
  const feeRaw = str(formData, "fixedFee");
  const fee = feeRaw ? parseMoneyToCents(feeRaw) : null;
  if (feeRaw && fee === null) return { error: "Los honorarios pactados no son un importe válido" } as const;
  const billingType = str(formData, "billingType");
  const money = (name: string, label: string, parse: (s: string) => number | null = parseMoneyToCents) => {
    const raw = str(formData, name);
    if (!raw) return { cents: null };
    const cents = parse(raw);
    return cents === null || cents < 0 ? { error: `${label} no es un importe válido` } : { cents };
  };
  const base = money("feeBase", "La cuantía");
  if ("error" in base) return { error: base.error } as const;
  const rate = money("hourlyRate", "La tarifa por hora", parseRateToCents);
  if ("error" in rate) return { error: rate.error } as const;
  const suggested = money("suggestedFee", "El monto sugerido");

  const parsed = matterSchema.safeParse({
    title: str(formData, "title"),
    clientId: intOrNull(formData, "clientId") ?? undefined,
    area: str(formData, "area"),
    responsibleId: intOrNull(formData, "responsibleId"),
    court: optStr(formData, "court"),
    courtCaseNumber: optStr(formData, "courtCaseNumber"),
    opposingParty: optStr(formData, "opposingParty"),
    description: optStr(formData, "description"),
    billingType,
    fixedFeeCents: billingType === "tarifa_fija" ? fee : null,
    serviceId: intOrNull(formData, "serviceId"),
    feeBaseCents: base.cents,
    suggestedFeeCents: "cents" in suggested ? suggested.cents : null,
    hourlyRateCents: billingType === "por_horas" ? rate.cents : null,
    openedAt: str(formData, "openedAt") || todayISO(),
    visibility: str(formData, "visibility") || undefined,
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) } as const;
  return { data: parsed.data } as const;
}

export async function createMatterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const result = parseMatter(formData);
  if ("error" in result) return { error: result.error };

  // El cliente debe ser uno que puedas ver; si es confidencial, sus expedientes nunca son abiertos.
  const client = await getAccessibleClient(user, result.data.clientId);
  if (!client) return { error: CLIENT_ACCESS_DENIED };
  const service = await serviceFor(result.data.serviceId);
  if (service === false) return { error: "El servicio elegido ya no existe en el tarifario." };
  // Mismo cliente y mismo título: casi seguro es un doble clic o un expediente repetido. Se avisa con su número.
  const [dup] = await db
    .select({ number: matters.number })
    .from(matters)
    .where(and(eq(matters.clientId, result.data.clientId), sql`lower(${matters.title}) = lower(${result.data.title})`))
    .limit(1);
  if (dup) return { error: `Este cliente ya tiene un expediente con ese título (${dup.number}). Si es otro proceso, cambia el título para distinguirlo.` };
  const visibility = minimumMatterVisibility(client, result.data.visibility ?? "abierto");
  if (visibility === "confidencial") {
    if (result.data.responsibleId === null) return { error: "Un expediente confidencial necesita un responsable." };
    const [resp] = await db.select({ active: users.active }).from(users).where(eq(users.id, result.data.responsibleId));
    if (!resp?.active) return { error: "El responsable de un expediente confidencial debe ser una persona activa." };
  }

  const row = await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    const number = await nextMatterNumber(tx);
    const [created] = await tx
      .insert(matters)
      .values({ ...result.data, visibility, number })
      .returning({ id: matters.id });
    // Por proceso con un servicio que se cobra por etapas: se reparten los honorarios.
    if (result.data.billingType === "tarifa_fija" && service?.stages.length && result.data.fixedFeeCents) {
      await replaceMatterStages(tx, created.id, result.data.fixedFeeCents, service.stages);
    }
    // Quien crea un expediente restringido o confidencial sin ser su responsable no puede quedarse sin
    // acceso a lo que acaba de crear: se le añade como miembro. (Un administrador ya ve los restringidos,
    // pero no los confidenciales.)
    const creatorNeedsMembership =
      (visibility === "restringido" && !can(user, "expedientes.ver_restringidos")) || visibility === "confidencial";
    if (creatorNeedsMembership && result.data.responsibleId !== user.id) {
      await tx.insert(matterMembers).values({ matterId: created.id, userId: user.id, addedById: user.id });
    }
    if (visibility !== "abierto") {
      const why = visibility !== (result.data.visibility ?? "abierto") ? " (el cliente es confidencial)" : " (al crearlo)";
      await logAccessChange(created.id, user.id, "visibilidad", `Visibilidad: ${describeVisibility(visibility)}${why}`, tx);
    }
    return created;
  });
  revalidatePath("/expedientes");
  redirect(`/expedientes/${row.id}?tab=escritos&nuevo=1`);
}

export async function updateMatterAction(
  id: number,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const current = await getWritableMatter(user, id);
  if (!current) return { error: ACCESS_DENIED };
  const result = parseMatter(formData);
  if ("error" in result) return { error: result.error };
  const service = await serviceFor(result.data.serviceId);
  if (service === false) return { error: "El servicio elegido ya no existe en el tarifario." };

  // Solo los administradores y el responsable actual pueden cambiar quién es el responsable.
  const canManage = canManageMatterAccess(user, current);
  const { visibility: _ignored, ...editable } = result.data; // la visibilidad solo se cambia en la pestaña Acceso
  const data = canManage ? editable : { ...editable, responsibleId: current.responsibleId };

  // Un expediente confidencial no puede quedarse sin responsable activo (nadie podría gestionarlo).
  if (current.visibility === "confidencial" && data.responsibleId !== current.responsibleId) {
    if (data.responsibleId === null) return { error: "Un expediente confidencial necesita un responsable." };
    const [next] = await db.select({ active: users.active }).from(users).where(eq(users.id, data.responsibleId));
    if (!next?.active) return { error: "El responsable de un expediente confidencial debe ser una persona activa." };
  }

  // Cambiar de cliente: solo a uno que puedas ver, y un cliente confidencial no admite expedientes abiertos.
  let visibility = current.visibility;
  if (data.clientId !== current.clientId) {
    const newClient = await getAccessibleClient(user, data.clientId);
    if (!newClient) return { error: CLIENT_ACCESS_DENIED };
    // Las facturas ya emitidas llevan el cliente anterior: si el expediente cambiara de cliente quedarían a nombre de otro.
    const [{ n: issued }] = await db.select({ n: count() }).from(invoices).where(and(eq(invoices.matterId, id), sql`${invoices.status} <> 'borrador' and ${invoices.status} <> 'anulada'`));
    if (issued > 0) return { error: `Este expediente tiene ${issued} factura${issued === 1 ? "" : "s"} emitida${issued === 1 ? "" : "s"} a nombre del cliente actual, así que no se puede pasar a otro cliente. Anula las facturas o abre un expediente nuevo para el otro cliente.` };
    visibility = minimumMatterVisibility(newClient, current.visibility);
  }
  // Todo o nada: los datos, las anotaciones en el historial y la reasignación de eventos.
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(matters).set({ ...data, visibility }).where(eq(matters.id, id));
    // Etapas de cobro: si ninguna está facturada, se rehacen según el servicio y el monto nuevos.
    const feeChanged = data.billingType !== current.billingType || data.fixedFeeCents !== current.fixedFeeCents || data.serviceId !== current.serviceId;
    if (feeChanged) {
      const stages = await tx.select({ invoiceId: matterFeeStages.invoiceId }).from(matterFeeStages).where(eq(matterFeeStages.matterId, id));
      if (!stages.some((st) => st.invoiceId !== null)) {
        const next = data.billingType === "tarifa_fija" && data.fixedFeeCents && service ? service.stages : [];
        if (next.length || stages.length) await replaceMatterStages(tx, id, data.fixedFeeCents ?? 0, next);
      }
    }
    if (visibility !== current.visibility) {
      await logAccessChange(id, user.id, "visibilidad", `Visibilidad: ${describeVisibility(visibility)} (el nuevo cliente es confidencial)`, tx);
    }
    if (canManage && data.responsibleId !== current.responsibleId) {
      const names = await tx.select({ id: users.id, name: users.name }).from(users);
      const nameOf = (uid: number | null) => names.find((n) => n.id === uid)?.name ?? "sin asignar";
      await logAccessChange(id, user.id, "responsable", `Responsable: ${nameOf(current.responsibleId)} → ${nameOf(data.responsibleId)}`, tx);
    }
    // El responsable anterior puede haber perdido el acceso, y con él sus eventos pendientes.
    await reassignLostAccessEvents(id, user.id, tx);
  });
  revalidatePath("/expedientes");
  // Si quien edita ya no ve el expediente (se quitó como responsable), no se le deja en un 404.
  if (!(await getWritableMatter(user, id))) redirect("/expedientes");
  redirect(`/expedientes/${id}`);
}

/** El servicio del tarifario (null si no se eligió; false si no existe). */
async function serviceFor(serviceId: number | null): Promise<{ id: number; stages: { name: string; percent: number }[] } | null | false> {
  if (!serviceId) return null;
  const [svc] = await db.select({ id: feeServices.id, stages: feeServices.stages }).from(feeServices).where(eq(feeServices.id, serviceId)).limit(1);
  return svc ?? false;
}

const statusSchema = z.enum(["abierto", "en_curso", "en_espera", "cerrado", "archivado"]);

export async function changeStatusAction(id: number, formData: FormData) {
  const user = await requireUser();
  if (!(await getWritableMatter(user, id))) redirect("/expedientes");
  const status = statusSchema.safeParse(str(formData, "status"));
  if (!status.success) redirect(`/expedientes/${id}`);

  const closing = status.data === "cerrado" || status.data === "archivado";
  // Cerrar o archivar pasa por la lista de control; el servidor no acepta el atajo aunque alguien lo pida directamente.
  if (closing && (await closingBlockersFor(user, id)).length > 0) redirect(`/expedientes/${id}/cerrar`);
  await asSessionActor((tx) => tx
    .update(matters)
    // Archivar un expediente ya cerrado no cambia su fecha de cierre: se conserva la original.
    .set({ status: status.data, closedAt: closing ? sql`coalesce(${matters.closedAt}, ${todayISO()}::date)` : null })
    .where(eq(matters.id, id)));
  revalidatePath("/expedientes");
  revalidatePath(`/expedientes/${id}`);
  redirect(`/expedientes/${id}`);
}

export async function addNoteAction(
  matterId: number,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) return { error: ACCESS_DENIED };
  const body = str(formData, "body");
  if (body.length < 2) return { error: "Escribe el contenido de la nota." };
  if (body.length > 10000) return { error: "La nota es demasiado larga (máximo 10.000 caracteres)." };

  // «Avisar a»: solo personas que pueden ver el expediente (se vuelve a comprobar aquí).
  const requested = [...new Set(formData.getAll("notify").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
  let notify: { id: number; name: string }[] = [];
  if (requested.length > 0) {
    const matter = await getWritableMatter(user, matterId);
    const allowed = matter ? await mentionableUsers(matter, user.id) : [];
    notify = allowed.filter((u) => requested.includes(u.id));
    if (notify.length !== requested.length) return { error: "Alguna de las personas elegidas no puede ver este expediente." };
  }
  const text = notify.length ? `${notify.map((u) => `@${u.name}`).join(" ")} ${body}` : body;

  await db.transaction(async (tx) => {
    const [note] = await tx.insert(matterNotes).values({ matterId, authorId: user.id, body: text }).returning({ id: matterNotes.id });
    if (notify.length) await tx.insert(noteMentions).values(notify.map((u) => ({ noteId: note.id, matterId, userId: u.id })));
  });
  revalidatePath(`/expedientes/${matterId}`);
  revalidatePath("/");
  return { ok: notify.length ? `Nota añadida. Se avisó a ${notify.map((u) => u.name).join(", ")}.` : "Nota añadida." };
}

/** Abre una mención: la marca como leída y lleva a las notas del expediente. */
export async function openMentionAction(mentionId: number) {
  const user = await requireUser();
  const [m] = await db
    .update(noteMentions)
    .set({ readAt: new Date() })
    .where(and(eq(noteMentions.id, mentionId), eq(noteMentions.userId, user.id)))
    .returning({ matterId: noteMentions.matterId });
  revalidatePath("/");
  redirect(m ? `/expedientes/${m.matterId}?tab=notas` : "/");
}

export async function markMentionsReadAction() {
  const user = await requireUser();
  await db.update(noteMentions).set({ readAt: new Date() }).where(and(eq(noteMentions.userId, user.id), isNull(noteMentions.readAt)));
  revalidatePath("/");
}

export async function deleteNoteAction(noteId: number, matterId: number) {
  const user = await requireUser();
  if (!(await canWriteNote(user, noteId))) return;
  // Solo el autor, o quien tenga «borrar notas de otras personas», puede borrar una nota.
  const condition =
    can(user, "notas.borrar_todas")
      ? eq(matterNotes.id, noteId)
      : and(eq(matterNotes.id, noteId), eq(matterNotes.authorId, user.id));
  const [gone] = await asActor(user.id, (tx) => tx.delete(matterNotes).where(condition).returning({ id: matterNotes.id }));
  if (gone) await offerUndo(user.id, "matter_notes", noteId);
  revalidatePath(`/expedientes/${matterId}`);
}

export async function deleteMatterAction(id: number) {
  const user = await requirePermission("expedientes.borrar");
  // Tener el permiso no basta: sin acceso (p. ej. un confidencial) tampoco se puede borrar.
  if (!(await getWritableMatter(user, id))) redirect("/expedientes");

  const [{ n }] = await db.select({ n: count() }).from(invoices).where(eq(invoices.matterId, id));
  if (n > 0) redirect(`/expedientes/${id}?error=has_invoices`);

  // Los archivos se conservan 30 días (papelera); los limpia el mantenimiento si nadie recupera el expediente.
  await asActor(user.id, (tx) => tx.delete(matters).where(eq(matters.id, id)));
  await offerUndo(user.id, "matters", id);

  revalidatePath("/expedientes");
  redirect("/expedientes");
}

/** Datos del caso que usan las calculadoras (fechas laborales, salario, cuota de pensión). Vacío = sin dato. */
export async function saveCaseDataAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) return { error: ACCESS_DENIED };
  const date = (k: string) => {
    const v = str(formData, k);
    return v === "" ? null : isSaneISODate(v) ? v : undefined;
  };
  const money = (k: string) => {
    const v = str(formData, k);
    if (v === "") return null;
    const c = parseMoneyToCents(v);
    return c !== null && c >= 0 ? c : undefined;
  };
  const workStartedOn = date("ingreso");
  const workEndedOn = date("salida");
  const monthlySalaryCents = money("salario");
  const alimonyCents = money("cuota");
  if (workStartedOn === undefined || workEndedOn === undefined) return { error: "Revisa las fechas." };
  if (workStartedOn && workEndedOn && workEndedOn < workStartedOn) return { error: "La fecha de salida es anterior a la de ingreso." };
  if (monthlySalaryCents === undefined || alimonyCents === undefined) return { error: "Revisa los montos." };
  await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(matters).set({ workStartedOn, workEndedOn, monthlySalaryCents, alimonyCents }).where(eq(matters.id, matterId));
  });
  revalidatePath(`/expedientes/${matterId}`);
  return { ok: "Datos del caso guardados. Las calculadoras los usarán al abrirse desde este expediente." };
}
