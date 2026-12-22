import "server-only";
import { db } from "@/db";
import { messageTemplates } from "@/db/schema";
import { fillTemplate, isTemplateKey, type TemplateKey } from "./message-templates-core";

/** Los textos propios que el despacho guardó (los que no están se escriben con el texto original). */
export async function customTemplates(): Promise<Partial<Record<TemplateKey, string>>> {
  const rows = await db.select().from(messageTemplates);
  const out: Partial<Record<TemplateKey, string>> = {};
  for (const r of rows) if (isTemplateKey(r.key) && r.body.trim()) out[r.key] = r.body;
  return out;
}

/** El mensaje con el texto propio del despacho, o null si no tiene uno (entonces se usa el de siempre). */
export async function customMessage(key: TemplateKey, vars: Record<string, string>): Promise<string | null> {
  const t = (await customTemplates())[key];
  return t ? fillTemplate(t, vars) : null;
}
