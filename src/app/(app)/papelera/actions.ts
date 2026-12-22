"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { clearUndo, restoreFromTrash } from "@/lib/trash";

export type TrashState = { ok?: string; error?: string };

/** Recupera algo de la papelera. */
export async function restoreTrashAction(auditId: number, _prev: TrashState): Promise<TrashState> {
  const user = await requireUser();
  const r = await restoreFromTrash(user, auditId);
  if (!r.ok) return { error: r.error };
  revalidatePath("/papelera");
  revalidatePath("/", "layout");
  return { ok: `Se recuperó «${r.label}».` };
}

/** «Deshacer» del aviso que sale justo después de borrar: recupera y lleva a donde estaba. */
export async function undoDeleteAction(auditId: number) {
  const user = await requireUser();
  const r = await restoreFromTrash(user, auditId);
  await clearUndo();
  if (!r.ok) redirect(`/papelera?error=${encodeURIComponent(r.error)}`);
  revalidatePath("/", "layout");
  redirect(r.matterId !== null ? `/expedientes/${r.matterId}` : r.table === "clients" ? "/clientes" : "/papelera");
}

export async function dismissUndoAction() {
  await requireUser();
  await clearUndo();
  revalidatePath("/", "layout");
}
