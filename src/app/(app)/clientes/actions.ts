"use server";

import { and, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { clients, invoices, matters } from "@/db/schema";
import { getAccessibleClient } from "@/lib/access";
import { reassignLostAccessEvents } from "@/lib/access-effects";
import { logAccessChange, logClientAccessChange } from "@/lib/access-log";
import { CLIENT_ACCESS_DENIED, describeVisibility } from "@/lib/access-rules";
import { firstZodError, str, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { stampSessionActor, asSessionActor, asActor } from "@/lib/data-audit";

import { parseMoneyToCents } from "@/lib/money";
import { parseClient } from "@/lib/client-parse";
import { offerUndo } from "@/lib/trash";

/** Mensaje si ya existe otro cliente con la misma identificación (solo nombra a quien la persona puede ver). */
async function duplicateIdMessage(user: Awaited<ReturnType<typeof requireUser>>, taxId: string | null, exceptId?: number): Promise<string | null> {
  if (!taxId) return null;
  const [dup] = await db
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(and(eq(clients.taxId, taxId), exceptId ? ne(clients.id, exceptId) : undefined))
    .limit(1);
  if (!dup) return null;
  const visible = await getAccessibleClient(user, dup.id);
  return visible
    ? `Ya existe un cliente con esa identificación: «${visible.name}». Búscalo en Mis clientes en lugar de crearlo de nuevo.`
    : "Ya existe un cliente con esa identificación, pero no tienes acceso a su ficha. Pide acceso a quien lo registró.";
}

/**
 * Tarifa por hora pactada con el cliente. Solo la fija quien ve la facturación; si el campo no viene
 * (o la persona no tiene ese permiso) se deja como estaba.
 */
function clientRatePatch(user: Parameters<typeof can>[0], formData: FormData): { hourlyRateCents?: number | null; error?: string } {
  if (!can(user, "facturacion.ver") || !formData.has("hourlyRate")) return {};
  const raw = str(formData, "hourlyRate");
  if (!raw) return { hourlyRateCents: null };
  const cents = parseMoneyToCents(raw);
  if (cents === null || cents < 0 || cents > 2_000_000_000) return { error: "La tarifa por hora del cliente no es un importe válido." };
  return { hourlyRateCents: cents === 0 ? null : cents };
}

export async function createClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseClient(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };
  const dupMsg = await duplicateIdMessage(user, parsed.data.taxId);
  if (dupMsg) return { error: dupMsg };

  // Solo con el permiso «gestionar clientes» se puede dar de alta un cliente confidencial.
  const visibility = str(formData, "visibility") === "confidencial" && can(user, "clientes.gestionar") ? "confidencial" : "abierto";
  const rate = clientRatePatch(user, formData);
  if (rate.error) return { error: rate.error };
  const row = await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    const [created] = await tx.insert(clients).values({ ...parsed.data, ...rate, visibility, createdById: user.id }).returning({ id: clients.id });
    if (visibility === "confidencial") await logClientAccessChange(created.id, user.id, "Cliente creado como confidencial", tx);
    return created;
  });
  revalidatePath("/clientes");
  // Se creó desde «Nuevo expediente»: se vuelve allí con el cliente elegido y lo que ya se había escrito.
  if (str(formData, "carry_volver") === "expediente") {
    const back = new URLSearchParams({ cliente: String(row.id) });
    for (const k of ["titulo", "area", "juzgado", "contraparte"]) {
      const v = str(formData, `carry_${k}`).slice(0, 250);
      if (v) back.set(k, v);
    }
    redirect(`/expedientes/nuevo?${back.toString()}`);
  }
  redirect(`/clientes/${row.id}`);
}

export async function updateClientAction(
  id: number,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getAccessibleClient(user, id))) return { error: CLIENT_ACCESS_DENIED };
  const parsed = parseClient(formData);
  if (!parsed.success) return { error: firstZodError(parsed.error) };
  const dupMsg = await duplicateIdMessage(user, parsed.data.taxId, id);
  if (dupMsg) return { error: dupMsg };

  const rate = clientRatePatch(user, formData);
  if (rate.error) return { error: rate.error };
  await asSessionActor((tx) => tx.update(clients).set({ ...parsed.data, ...rate }).where(eq(clients.id, id)));
  revalidatePath("/clientes");
  redirect(`/clientes/${id}`);
}

export async function deleteClientAction(id: number) {
  const user = await requireUser();
  if (!(await getAccessibleClient(user, id))) redirect("/clientes");
  if (!can(user, "clientes.gestionar")) redirect(`/clientes/${id}?error=forbidden`);

  const [{ m }] = await db.select({ m: count() }).from(matters).where(eq(matters.clientId, id));
  const [{ i }] = await db.select({ i: count() }).from(invoices).where(eq(invoices.clientId, id));
  if (m > 0 || i > 0) redirect(`/clientes/${id}?error=in_use`);

  await asActor(user.id, (tx) => tx.delete(clients).where(eq(clients.id, id)));
  await offerUndo(user.id, "clients", id);
  revalidatePath("/clientes");
  redirect("/clientes");
}

/**
 * Cambia la confidencialidad de un cliente. Solo quien lo dio de alta o un administrador con acceso.
 * Al hacerlo confidencial, sus expedientes abiertos pasan a restringidos (un cliente confidencial no
 * admite expedientes abiertos) y los eventos de quien pierde acceso se reasignan.
 */
export async function setClientVisibilityAction(clientId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const client = await getAccessibleClient(user, clientId);
  if (!client) return { error: CLIENT_ACCESS_DENIED };
  if (!(can(user, "clientes.gestionar_todos") || (can(user, "clientes.gestionar") && client.createdById === user.id))) {
    return { error: "Solo quien dio de alta al cliente o un administrador con acceso puede cambiar su confidencialidad." };
  }
  const target = str(formData, "visibility") === "confidencial" ? "confidencial" : "abierto";
  if (target === client.visibility) return { ok: "Sin cambios." };

  // Todo o nada: el cliente, sus expedientes abiertos, el historial y la reasignación de eventos.
  const converted = await db.transaction(async (tx) => {
    await stampSessionActor(tx);
    await tx.update(clients).set({ visibility: target }).where(eq(clients.id, clientId));
    await logClientAccessChange(clientId, user.id, target === "confidencial" ? "Cliente marcado como confidencial" : "Cliente ya no es confidencial", tx);
    let n = 0;
    if (target === "confidencial") {
      const open = await tx.select({ id: matters.id }).from(matters).where(and(eq(matters.clientId, clientId), eq(matters.visibility, "abierto")));
      for (const m of open) {
        await tx.update(matters).set({ visibility: "restringido" }).where(eq(matters.id, m.id));
        await logAccessChange(m.id, user.id, "visibilidad", `Visibilidad: ${describeVisibility("restringido")} (el cliente pasó a ser confidencial)`, tx);
        await reassignLostAccessEvents(m.id, user.id, tx);
        n++;
      }
    }
    return n;
  });
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId}`);
  revalidatePath("/expedientes");
  revalidatePath("/");
  return { ok: target === "confidencial" ? `Cliente confidencial.${converted ? ` ${converted} expediente(s) abierto(s) pasaron a restringido.` : ""}` : "El cliente ya no es confidencial. Sus expedientes conservan su visibilidad actual." };
}
