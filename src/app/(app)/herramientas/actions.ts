"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { cleanToolIds, getTool, toggleFavorite } from "@/lib/tools-catalog";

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
