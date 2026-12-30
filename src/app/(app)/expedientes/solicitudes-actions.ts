"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { str, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { GRANT_DURATIONS, type GrantDuration } from "@/lib/access-rules";
import { decideRequest, requestWriteAccess, revokeGrant } from "@/lib/matter-write";
import { pushAccessRequest } from "@/lib/push";

/** La persona que solo puede ver un expediente ajeno pide acceso para editarlo; a quien lo lleva le llega un aviso. */
export async function requestAccessAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const r = await requestWriteAccess(user, matterId, str(formData, "message") || null);
  if (!r.ok) return { error: r.error };
  await pushAccessRequest(r.ownerId, r.requestId, user.name, r.number);
  revalidatePath(`/expedientes/${matterId}`);
  revalidatePath("/expedientes/solicitudes");
  revalidatePath("/");
  return { ok: "Pedido enviado. Cuando respondan lo verás aquí." };
}

const decideSchema = z.object({ id: z.number().int().positive(), decision: z.enum(["aprobar", "rechazar"]) });

/** Quien lleva el expediente (o la administración) responde un pedido, eligiendo por cuánto tiempo si lo aprueba. */
export async function decideRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = decideSchema.safeParse({ id: Number(formData.get("id")), decision: str(formData, "decision") });
  if (!parsed.success) return { error: "Pedido no válido." };
  const dur = str(formData, "duration") as GrantDuration;
  const r = await decideRequest(user, parsed.data.id, parsed.data.decision, dur in GRANT_DURATIONS ? dur : "24h");
  if (!r.ok) return { error: r.error };
  revalidatePath("/expedientes/solicitudes");
  revalidatePath("/");
  return { ok: parsed.data.decision === "aprobar" ? "Permiso concedido." : "Pedido rechazado." };
}

export async function revokeGrantAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "Permiso no válido." };
  const r = await revokeGrant(user, id);
  if (!r.ok) return { error: r.error };
  revalidatePath("/expedientes/solicitudes");
  return { ok: "Permiso retirado." };
}
