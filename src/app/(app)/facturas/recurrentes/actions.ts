"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { recurringInvoices } from "@/db/schema";
import { str, intOrNull, type ActionState } from "@/lib/actions";
import { getAccessibleClient } from "@/lib/access";
import { getWritableMatter } from "@/lib/matter-write";
import { CLIENT_ACCESS_DENIED } from "@/lib/access-rules";
import { requirePermission } from "@/lib/auth";
import { asSessionActor } from "@/lib/data-audit";
import { parseMoneyToCents } from "@/lib/money";
import { clampDay } from "@/lib/recurring";
import { runRecurring } from "@/lib/recurring-db";

const PATH = "/facturas/recurrentes";

export async function createRecurringAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requirePermission("facturacion.emitir");
  const clientId = intOrNull(formData, "clientId");
  if (!clientId) return { error: "Elige un cliente." };
  if (!(await getAccessibleClient(user, clientId))) return { error: CLIENT_ACCESS_DENIED };
  const matterId = intOrNull(formData, "matterId");
  if (matterId) {
    const m = await getWritableMatter(user, matterId);
    if (!m || m.clientId !== clientId) return { error: "Ese expediente no es de este cliente." };
  }
  const description = str(formData, "description");
  if (description.length < 3 || description.length > 300) return { error: "Describe el servicio (3 a 300 caracteres)." };
  const amount = parseMoneyToCents(str(formData, "amount"));
  if (amount === null || amount <= 0 || amount > 2_000_000_000_000) return { error: "El importe mensual no es válido." };
  const rawDay = Number(str(formData, "dayOfMonth") || "1");
  if (!Number.isFinite(rawDay) || rawDay < 1 || rawDay > 28) return { error: "El día del mes debe estar entre 1 y 28." };
  await asSessionActor((tx) => tx.insert(recurringInvoices).values({ clientId, matterId, description, amountCents: amount, dayOfMonth: clampDay(rawDay), createdById: user.id }));
  revalidatePath(PATH);
  return { ok: "Cobro programado. El borrador se prepara solo cada mes." };
}

async function ruleOf(id: number) {
  const [r] = await db.select().from(recurringInvoices).where(eq(recurringInvoices.id, id)).limit(1);
  return r ?? null;
}

export async function toggleRecurringAction(id: number) {
  const user = await requirePermission("facturacion.emitir");
  const r = await ruleOf(id);
  if (!r || !(await getAccessibleClient(user, r.clientId))) return;
  await asSessionActor((tx) => tx.update(recurringInvoices).set({ active: !r.active }).where(eq(recurringInvoices.id, id)));
  revalidatePath(PATH);
}

export async function deleteRecurringAction(id: number) {
  const user = await requirePermission("facturacion.emitir");
  const r = await ruleOf(id);
  if (!r || !(await getAccessibleClient(user, r.clientId))) return;
  await asSessionActor((tx) => tx.delete(recurringInvoices).where(eq(recurringInvoices.id, id)));
  revalidatePath(PATH);
}

/** Prepara ya los borradores que toquen este mes (lo mismo que hace el cron diario). */
export async function runRecurringNowAction(): Promise<ActionState> {
  await requirePermission("facturacion.emitir");
  const r = await runRecurring();
  revalidatePath(PATH);
  revalidatePath("/facturas");
  revalidatePath("/pendientes");
  return { ok: r.created ? `Se prepararon ${r.created} borrador${r.created === 1 ? "" : "es"}. Revísalos en Facturas.` : "No había nada pendiente para este mes." };
}
