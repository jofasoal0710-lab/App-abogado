"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, matterNotes } from "@/db/schema";
import { canWriteEvent } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { str, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";

/** Guarda lo apuntado en la audiencia como nota del expediente (con la fecha y el tipo de audiencia). */
export async function saveHearingNotesAction(eventId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await canWriteEvent(user, eventId))) return { error: ACCESS_DENIED };
  const [e] = await db.select({ matterId: events.matterId, title: events.title, type: events.hearingType, startsAt: events.startsAt }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!e?.matterId) return { error: "Este evento no está ligado a un expediente: no hay dónde guardar la nota." };
  const text = str(formData, "notes").trim();
  if (text.length < 2) return { error: "Escribe lo que pasó en la audiencia." };
  if (text.length > 9000) return { error: "La nota es demasiado larga (máximo 9000 caracteres)." };
  await db.insert(matterNotes).values({ matterId: e.matterId, authorId: user.id, body: `Audiencia del ${formatDate(e.startsAt)} — ${e.type ?? e.title}\n\n${text}` });
  revalidatePath(`/expedientes/${e.matterId}`);
  return { ok: "Guardado como nota del expediente." };
}
