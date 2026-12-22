"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { matters, portalMessages } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { cleanMessage } from "@/lib/portal-extra-core";

export type ReplyState = { error?: string; ok?: string } | undefined;

/** El despacho responde al cliente en el portal. El expediente tiene que estar compartido con el cliente. */
export async function replyToClientAction(matterId: number, _prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const user = await requireUser();
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  if (!matter.portalShared) return { error: "Este expediente no está compartido con el cliente: actívalo en el expediente para que pueda ver tus respuestas." };
  const body = cleanMessage(String(formData.get("body") ?? ""));
  if (!body) return { error: "Escribe tu respuesta (hasta 2 000 caracteres)." };
  await db.insert(portalMessages).values({ matterId, clientId: matter.clientId, fromSide: "despacho", authorId: user.id, body });
  revalidatePath(`/expedientes/${matterId}/mensajes`);
  revalidatePath("/portal");
  return { ok: "Respuesta enviada. El cliente la verá en su portal." };
}

/** Marca como leídos los mensajes del cliente de este expediente. */
export async function markReadAction(matterId: number): Promise<void> {
  const user = await requireUser();
  if (!(await getAccessibleMatter(user, matterId))) return;
  await db.update(portalMessages).set({ readAt: new Date() }).where(and(eq(portalMessages.matterId, matterId), eq(portalMessages.fromSide, "cliente")));
  revalidatePath("/pendientes");
}
