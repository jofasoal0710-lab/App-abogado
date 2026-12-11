"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { events, matterNotifications } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getNotificationKind, PROC_CODES, proposeDeadlines } from "@/lib/notification-deadlines";

export type NotifState = { error?: string; ok?: string } | undefined;

/**
 * Guarda la notificación y crea en Control de plazos los plazos marcados. Las fechas se vuelven a
 * calcular aquí (no se confía en las del formulario); del formulario solo se toman qué plazos y sus títulos.
 */
export async function saveNotificationAction(matterId: number, _prev: NotifState, formData: FormData): Promise<NotifState> {
  const user = await requireUser();
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  const kindId = String(formData.get("tipo") ?? "");
  const notified = String(formData.get("fecha") ?? "");
  const closure = formData.get("cierre") === "1";
  const kind = getNotificationKind(kindId);
  if (!kind) return { error: "Elige qué se notificó." };
  const proposed = proposeDeadlines(kindId, notified, { closure });
  if (!proposed.length) return { error: "La fecha de notificación no es válida." };
  const chosen = proposed.filter((d) => formData.get(`sel_${d.key}`) === "1");
  for (const d of chosen) {
    const t = String(formData.get(`titulo_${d.key}`) ?? "").trim();
    if (t.length < 3 || t.length > 250) return { error: "Cada título debe tener entre 3 y 250 caracteres." };
    d.title = t;
  }
  const detail = String(formData.get("detalle") ?? "").trim().slice(0, 500) || null;

  await db.transaction(async (tx) => {
    await tx.insert(matterNotifications).values({ matterId, notifiedOn: notified, kind: kindId, detail, createdById: user.id });
    for (const d of chosen) {
      const notes = [
        `Notificación del ${formatDate(notified)}: ${kind.label} (${PROC_CODES[kind.code]}).`,
        detail ? `Detalle: ${detail}` : "",
        `${d.label}: ${d.days} días hábiles (${d.article}).`,
        ...d.explanation,
        closure ? "Se descontó el cierre colectivo de fin de año del Poder Judicial." : "",
        "Cálculo orientativo: revisar en cada caso.",
      ].filter(Boolean).join("\n");
      await tx.insert(events).values({ matterId, kind: "plazo", title: d.title, startsAt: new Date(`${d.due}T16:00`), notes: notes.slice(0, 5000), assignedId: user.id, createdById: user.id });
    }
  });
  revalidatePath(`/expedientes/${matterId}`);
  revalidatePath("/agenda");
  revalidatePath("/");
  redirect(`/expedientes/${matterId}?tab=agenda&notificacion=${chosen.length}`);
}
