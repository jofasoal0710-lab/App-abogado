"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { matters } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { asSessionActor } from "@/lib/data-audit";
import { isStage } from "@/lib/stages";

/** Cambia la etapa de un expediente (o la quita con ""). Solo de los que la persona puede ver. */
export async function setStageAction(matterId: number, stage: string): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!Number.isInteger(matterId)) return { error: "Expediente no válido." };
  const m = await getAccessibleMatter(user, matterId);
  if (!m) return { error: "No tienes acceso a ese expediente." };
  if (stage !== "" && !isStage(stage)) return { error: "Etapa no válida." };
  await asSessionActor((tx) => tx.update(matters).set({ stage: stage === "" ? null : stage }).where(eq(matters.id, matterId)));
  revalidatePath("/expedientes/tablero");
  revalidatePath(`/expedientes/${matterId}`);
  return { ok: true };
}
