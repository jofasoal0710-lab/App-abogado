"use server";

import { requireUser } from "@/lib/auth";
import { aiDraftEnabled, aiRateLimited, draftFacts, type AiResult } from "@/lib/ai-draft";
import { getTemplate } from "@/lib/forms/templates";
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

/** Campos que se pueden mejorar con IA y cómo se le explica a la IA qué son. */
const AI_FIELDS: Record<string, string> = { hechos: "hechos", pruebaDocumental: "prueba documental (descripción de cada documento)", pruebas: "prueba que se ofrece (descripción de cada elemento)" };

/**
 * «Mejorar con IA»: redacta las ideas base como hechos o prueba. Es un borrador: no guarda nada, solo devuelve la propuesta.
 * Los nombres de las partes se ocultan antes de salir (ver ai-draft.ts). Apagada si el despacho no configuró la clave.
 */
export async function improveWithAiAction(input: { templateKey: string; field: string; text: string; names: string[] }): Promise<AiResult> {
  const user = await requireUser();
  if (!aiDraftEnabled()) return { ok: false, error: "La redacción con IA no está activada en este despacho." };
  const kind = AI_FIELDS[String(input.field)];
  if (!kind) return { ok: false, error: "Este campo no se puede mejorar con IA." };
  if (aiRateLimited(user.id)) return { ok: false, error: "Usaste la IA muchas veces seguidas. Espera unos minutos." };
  const tpl = getTemplate(String(input.templateKey));
  const names = (Array.isArray(input.names) ? input.names : []).map((n) => String(n).slice(0, 120)).slice(0, 12);
  return draftFacts({ kind, context: tpl?.title ?? "", text: String(input.text ?? "").slice(0, 8000), names });
}
