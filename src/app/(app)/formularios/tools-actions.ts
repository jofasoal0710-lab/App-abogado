"use server";

import { requireUser } from "@/lib/auth";
import { checkFields, type FieldIssues } from "@/lib/spellcheck";

/** Límite sencillo por persona (las búsquedas se lanzan al escribir). */
const recent = new Map<number, number[]>();
function limited(userId: number, max: number) {
  const now = Date.now();
  const mine = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= max) return true;
  recent.set(userId, [...mine, now]);
  return false;
}

/** Revisa la ortografía y el estilo de los campos de texto de un formulario (en el servidor). */
export async function checkSpellingAction(fields: { field: string; label: string; text: string }[]): Promise<FieldIssues[]> {
  const user = await requireUser();
  if (limited(user.id, 30)) return [];
  const clean = (Array.isArray(fields) ? fields : [])
    .slice(0, 60)
    .map((f) => ({ field: String(f.field).slice(0, 60), label: String(f.label).slice(0, 120), text: String(f.text ?? "").slice(0, 50_000) }));
  return checkFields(clean);
}
