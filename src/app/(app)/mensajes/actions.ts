"use server";

import { str } from "@/lib/actions";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { messageTemplates } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { MAX_TEMPLATE_LENGTH, isTemplateKey, unknownPlaceholders } from "@/lib/message-templates-core";

export type TemplateState = { ok?: string; error?: string };

export async function saveTemplateAction(key: string, _prev: TemplateState, formData: FormData): Promise<TemplateState> {
  const user = await requirePermission("plantillas.gestionar");
  if (!isTemplateKey(key)) return { error: "Ese mensaje no existe." };
  const body = str(formData, "body").replace(/\r\n/g, "\n");
  if (!body) return { error: "El mensaje no puede quedar vacío. Para volver al texto original, usa «Volver al original»." };
  if (body.length > MAX_TEMPLATE_LENGTH) return { error: `El mensaje es demasiado largo (máximo ${MAX_TEMPLATE_LENGTH} caracteres).` };
  const bad = unknownPlaceholders(key, body);
  if (bad.length) return { error: `Estos campos no existen en este mensaje: ${bad.map((b) => `{${b}}`).join(", ")}. Revisa cómo están escritos en la lista de campos.` };
  await db
    .insert(messageTemplates)
    .values({ key, body, updatedById: user.id })
    .onConflictDoUpdate({ target: messageTemplates.key, set: { body, updatedById: user.id, updatedAt: new Date() } });
  revalidatePath("/mensajes");
  return { ok: "Guardado. Los mensajes nuevos usarán este texto." };
}

export async function resetTemplateAction(key: string, _prev: TemplateState): Promise<TemplateState> {
  await requirePermission("plantillas.gestionar");
  if (!isTemplateKey(key)) return { error: "Ese mensaje no existe." };
  await db.delete(messageTemplates).where(eq(messageTemplates.key, key));
  revalidatePath("/mensajes");
  return { ok: "Se volvió al texto original." };
}
