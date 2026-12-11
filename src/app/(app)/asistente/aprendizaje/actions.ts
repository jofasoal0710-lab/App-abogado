"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { assistantExamples, assistantSettings } from "@/db/schema";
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
