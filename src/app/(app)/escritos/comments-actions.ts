"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { writingComments } from "@/db/schema";
import { str, type ActionState } from "@/lib/actions";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { asSessionActor } from "@/lib/data-audit";
import { can } from "@/lib/permissions";
import { getAccessibleWriting } from "@/lib/writings";

const MAX_BODY = 2000;
const MAX_QUOTE = 500;

export async function addWritingCommentAction(writingId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getAccessibleWriting(user, writingId))) return { error: ACCESS_DENIED };
  const body = str(formData, "body");
  if (body.length < 2) return { error: "Escribe el comentario." };
  if (body.length > MAX_BODY) return { error: `El comentario no puede pasar de ${MAX_BODY} caracteres.` };
  const quote = str(formData, "quote").slice(0, MAX_QUOTE);
  await asSessionActor((tx) => tx.insert(writingComments).values({ writingId, authorId: user.id, quote, body }));
  revalidatePath(`/escritos/${writingId}`);
  return { ok: "Comentario agregado." };
}

/** Marca como resuelto (o lo reabre). Cualquiera que vea el escrito puede resolver. */
export async function toggleWritingCommentAction(commentId: number) {
  const user = await requireUser();
  const [c] = await db.select().from(writingComments).where(eq(writingComments.id, commentId)).limit(1);
  if (!c || !(await getAccessibleWriting(user, c.writingId))) return;
  const done = c.resolvedAt !== null;
  await asSessionActor((tx) =>
    tx
      .update(writingComments)
      .set(done ? { resolvedAt: null, resolvedById: null } : { resolvedAt: new Date(), resolvedById: user.id })
      .where(eq(writingComments.id, commentId)),
  );
  revalidatePath(`/escritos/${c.writingId}`);
}

/** Borra un comentario: su autor, o quien administra el equipo. */
export async function deleteWritingCommentAction(commentId: number) {
  const user = await requireUser();
  const [c] = await db.select().from(writingComments).where(eq(writingComments.id, commentId)).limit(1);
  if (!c || !(await getAccessibleWriting(user, c.writingId))) return;
  if (c.authorId !== user.id && !can(user, "equipo.gestionar")) return;
  await asSessionActor((tx) => tx.delete(writingComments).where(and(eq(writingComments.id, commentId))));
  revalidatePath(`/escritos/${c.writingId}`);
}
