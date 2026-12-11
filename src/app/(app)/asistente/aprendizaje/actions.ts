"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { assistantExamples, assistantSettings, assistantUnanswered } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { isLearnable } from "@/lib/assistant-learning";

const PATH = "/asistente/aprendizaje";

export async function setLearningAction(formData: FormData) {
  await requirePermission("equipo.gestionar");
  const learn = formData.get("learn") === "on";
  await db.insert(assistantSettings).values({ id: 1, learn }).onConflictDoUpdate({ target: assistantSettings.id, set: { learn, updatedAt: new Date() } });
  revalidatePath(PATH);
}

export async function changeExampleKindAction(id: number, formData: FormData) {
  await requirePermission("equipo.gestionar");
  const kind = formData.get("kind");
  if (!Number.isInteger(id) || !isLearnable(kind)) return;
  await db.update(assistantExamples).set({ kind, source: "correccion" }).where(eq(assistantExamples.id, id));
  revalidatePath(PATH);
}

export async function deleteExampleAction(id: number) {
  await requirePermission("equipo.gestionar");
  if (!Number.isInteger(id)) return;
  await db.delete(assistantExamples).where(eq(assistantExamples.id, id));
  revalidatePath(PATH);
}

export async function forgetAllAction() {
  await requirePermission("equipo.gestionar");
  await db.delete(assistantExamples);
  revalidatePath(PATH);
}

/** Etiqueta con un clic una pregunta que el asistente no entendió: pasa a ser un ejemplo (con más peso que un 👍). */
export async function labelUnansweredAction(id: number, formData: FormData) {
  const user = await requirePermission("equipo.gestionar");
  const kind = formData.get("kind");
  if (!Number.isInteger(id) || !isLearnable(kind)) return;
  const [row] = await db.select({ text: assistantUnanswered.text }).from(assistantUnanswered).where(eq(assistantUnanswered.id, id));
  if (!row) return;
  await db
    .insert(assistantExamples)
    .values({ text: row.text, kind, source: "etiquetado", createdById: user.id })
    .onConflictDoUpdate({ target: assistantExamples.text, set: { kind, source: "etiquetado", createdById: user.id, createdAt: new Date() } });
  await db.update(assistantUnanswered).set({ status: "etiquetada", resolvedKind: kind }).where(eq(assistantUnanswered.id, id));
  revalidatePath(PATH);
}

export async function dismissUnansweredAction(id: number) {
  await requirePermission("equipo.gestionar");
  if (!Number.isInteger(id)) return;
  await db.update(assistantUnanswered).set({ status: "descartada" }).where(eq(assistantUnanswered.id, id));
  revalidatePath(PATH);
}

/** Entre dos frases que se contradicen, deja una: la otra se borra. */
export async function keepExampleAction(keepId: number, dropId: number) {
  await requirePermission("equipo.gestionar");
  if (!Number.isInteger(keepId) || !Number.isInteger(dropId)) return;
  await db.update(assistantExamples).set({ source: "etiquetado" }).where(eq(assistantExamples.id, keepId));
  await db.delete(assistantExamples).where(eq(assistantExamples.id, dropId));
  revalidatePath(PATH);
}
