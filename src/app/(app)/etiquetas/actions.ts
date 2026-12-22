"use server";

import { and, count, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { documentTags, documents, matterTags, tags } from "@/db/schema";
import { canAccessDocument, getAccessibleMatter } from "@/lib/access";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser, requirePermission } from "@/lib/auth";
import { type ActionState, str } from "@/lib/actions";
import { cleanTagName, isTagColor, MAX_TAGS_PER_ITEM, MAX_TAGS_TOTAL, MAX_TAG_NAME, nextColor } from "@/lib/tags";

/** Busca la etiqueta por nombre (sin distinguir mayúsculas) o la crea. Devuelve su id, o un error. */
async function findOrCreateTag(name: string, userId: number): Promise<{ id: number } | { error: string }> {
  if (name.length > MAX_TAG_NAME) return { error: `La etiqueta no puede pasar de ${MAX_TAG_NAME} caracteres.` };
  const [found] = await db.select({ id: tags.id }).from(tags).where(sql`lower(${tags.name}) = lower(${name})`).limit(1);
  if (found) return found;
  const [{ n }] = await db.select({ n: count() }).from(tags);
  if (n >= MAX_TAGS_TOTAL) return { error: `Ya hay ${MAX_TAGS_TOTAL} etiquetas: borra alguna que no uses antes de crear otra.` };
  // El índice único evita duplicados si dos personas crean la misma a la vez.
  const [created] = await db.insert(tags).values({ name, color: nextColor(n), createdById: userId }).onConflictDoNothing().returning({ id: tags.id });
  if (created) return created;
  const [again] = await db.select({ id: tags.id }).from(tags).where(sql`lower(${tags.name}) = lower(${name})`).limit(1);
  return again ?? { error: "No se pudo crear la etiqueta." };
}

export async function addMatterTagAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getAccessibleMatter(user, matterId))) return { error: ACCESS_DENIED };
  const name = cleanTagName(formData.get("name"));
  if (!name) return { error: "Escribe el nombre de la etiqueta." };
  const [{ n }] = await db.select({ n: count() }).from(matterTags).where(eq(matterTags.matterId, matterId));
  if (n >= MAX_TAGS_PER_ITEM) return { error: `Un expediente admite hasta ${MAX_TAGS_PER_ITEM} etiquetas.` };
  const tag = await findOrCreateTag(name, user.id);
  if ("error" in tag) return { error: tag.error };
  await db.insert(matterTags).values({ matterId, tagId: tag.id }).onConflictDoNothing();
  revalidatePath(`/expedientes/${matterId}`);
  revalidatePath("/expedientes");
  return { ok: "Etiqueta añadida." };
}

export async function removeMatterTagAction(matterId: number, tagId: number) {
  const user = await requireUser();
  if (!(await getAccessibleMatter(user, matterId))) return;
  await db.delete(matterTags).where(and(eq(matterTags.matterId, matterId), eq(matterTags.tagId, tagId)));
  revalidatePath(`/expedientes/${matterId}`);
  revalidatePath("/expedientes");
}

export async function addDocumentTagAction(documentId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await canAccessDocument(user, documentId))) return { error: ACCESS_DENIED };
  const name = cleanTagName(formData.get("name"));
  if (!name) return { error: "Escribe el nombre de la etiqueta." };
  const [{ n }] = await db.select({ n: count() }).from(documentTags).where(eq(documentTags.documentId, documentId));
  if (n >= MAX_TAGS_PER_ITEM) return { error: `Un documento admite hasta ${MAX_TAGS_PER_ITEM} etiquetas.` };
  const tag = await findOrCreateTag(name, user.id);
  if ("error" in tag) return { error: tag.error };
  await db.insert(documentTags).values({ documentId, tagId: tag.id }).onConflictDoNothing();
  const [d] = await db.select({ matterId: documents.matterId }).from(documents).where(eq(documents.id, documentId)).limit(1);
  revalidatePath("/documentos");
  if (d) revalidatePath(`/expedientes/${d.matterId}`);
  return { ok: "Etiqueta añadida." };
}

export async function removeDocumentTagAction(documentId: number, tagId: number) {
  const user = await requireUser();
  if (!(await canAccessDocument(user, documentId))) return;
  await db.delete(documentTags).where(and(eq(documentTags.documentId, documentId), eq(documentTags.tagId, tagId)));
  const [d] = await db.select({ matterId: documents.matterId }).from(documents).where(eq(documents.id, documentId)).limit(1);
  revalidatePath("/documentos");
  if (d) revalidatePath(`/expedientes/${d.matterId}`);
}

/** Administración: cambiar el color o el nombre de una etiqueta. */
export async function updateTagAction(tagId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("equipo.gestionar");
  const name = cleanTagName(formData.get("name"));
  const color = str(formData, "color");
  if (!name) return { error: "El nombre no puede quedar vacío." };
  if (name.length > MAX_TAG_NAME) return { error: `La etiqueta no puede pasar de ${MAX_TAG_NAME} caracteres.` };
  if (!isTagColor(color)) return { error: "Elige uno de los colores de la lista." };
  const [other] = await db.select({ id: tags.id }).from(tags).where(and(sql`lower(${tags.name}) = lower(${name})`, sql`${tags.id} <> ${tagId}`)).limit(1);
  if (other) return { error: "Ya existe otra etiqueta con ese nombre." };
  await db.update(tags).set({ name, color }).where(eq(tags.id, tagId));
  revalidatePath("/equipo/etiquetas");
  revalidatePath("/expedientes");
  return { ok: "Guardado." };
}

/** Administración: borra una etiqueta de todos los expedientes y documentos. */
export async function deleteTagAction(tagId: number) {
  await requirePermission("equipo.gestionar");
  await db.delete(tags).where(eq(tags.id, tagId));
  revalidatePath("/equipo/etiquetas");
  revalidatePath("/expedientes");
  revalidatePath("/documentos");
}
