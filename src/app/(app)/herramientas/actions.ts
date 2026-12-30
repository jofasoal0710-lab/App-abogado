"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, matterNotes, users } from "@/db/schema";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { formatDate, todayISO } from "@/lib/dates";
import { cleanToolIds, getTool, resultNote, toggleFavorite } from "@/lib/tools-catalog";

/** Marca o desmarca una herramienta como favorita (★). Devuelve la lista nueva. */
export async function toggleToolFavoriteAction(id: string): Promise<string[]> {
  const user = await requireUser();
  const [row] = await db.select({ favs: users.toolFavorites }).from(users).where(eq(users.id, user.id));
  const current = cleanToolIds(row?.favs);
  if (!getTool(String(id))) return current;
  const next = toggleFavorite(current, String(id));
  await db.update(users).set({ toolFavorites: next }).where(eq(users.id, user.id));
  revalidatePath("/herramientas");
  return next;
}

export type SaveResultState = { error?: string; ok?: string; href?: string } | undefined;

/**
 * Guarda el resultado de una calculadora en un expediente: como nota, o como plazo en Control de plazos
 * (a las 16:00 del día de vencimiento, asignado a quien lo crea, con el cálculo en las notas del plazo).
 */
export async function saveToolResultAction(input: { toolId: string; matterId: number; mode: "nota" | "plazo"; text: string; title?: string; due?: string }): Promise<SaveResultState> {
  const user = await requireUser();
  const tool = getTool(String(input.toolId));
  const matterId = Number(input.matterId);
  if (!tool) return { error: "Calculadora desconocida." };
  if (!Number.isInteger(matterId) || matterId <= 0) return { error: "Elige un expediente." };
  const matter = await getWritableMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  const text = String(input.text ?? "").trim();
  if (text.length < 5) return { error: "No hay ningún resultado que guardar." };
  const note = resultNote(tool.title, formatDate(todayISO()), text);
  const href = `/expedientes/${matterId}`;

  if (input.mode === "nota") {
    await db.insert(matterNotes).values({ matterId, authorId: user.id, body: note });
    revalidatePath(href);
    return { ok: `Guardado como nota en ${matter.number}.`, href: `${href}?tab=notas` };
  }
  if (input.mode !== "plazo") return { error: "Acción no válida." };
  const due = String(input.due ?? "");
  const startsAt = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(`${due}T16:00`) : new Date(NaN);
  if (Number.isNaN(startsAt.getTime())) return { error: "Este resultado no tiene una fecha de vencimiento." };
  const title = String(input.title ?? "").trim();
  if (title.length < 3 || title.length > 250) return { error: "El título del plazo debe tener entre 3 y 250 caracteres." };
  await db.insert(events).values({ matterId, kind: "plazo", title, startsAt, notes: note.slice(0, 5000), assignedId: user.id, createdById: user.id });
  revalidatePath(href);
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: `Plazo agregado a Control de plazos (${formatDate(due)}, ${matter.number}).`, href: `${href}?tab=agenda` };
}
