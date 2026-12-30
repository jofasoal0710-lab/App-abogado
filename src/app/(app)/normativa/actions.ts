"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { matterCitations } from "@/db/schema";
import { optStr, str, type ActionState } from "@/lib/actions";
import { getWritableMatter } from "@/lib/matter-write";
import { requirePermission, requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { parseLawText } from "@/lib/law-parser";
import { replaceLawText } from "@/lib/laws";
import { getNorm } from "@/lib/normativa";
import { asActor } from "@/lib/data-audit";

export async function deleteCitationAction(matterId: number, citationId: number) {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) return;
  await asActor(user.id, (tx) => tx.delete(matterCitations).where(and(eq(matterCitations.id, citationId), eq(matterCitations.matterId, matterId))));
  revalidatePath(`/expedientes/${matterId}`);
}

const MAX_TEXT = 5_000_000;

/** Carga (o sustituye) el texto completo de una ley del catálogo, pegado o en un .txt. */
export async function loadLawTextAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requirePermission("equipo.gestionar");
  const norm = getNorm(str(formData, "normKey"));
  if (!norm) return { error: "Elige la ley del catálogo." };
  let text = str(formData, "text");
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_TEXT) return { error: "El archivo es demasiado grande (máximo 5 MB de texto)." };
    if (!/\.txt$/i.test(file.name) && file.type !== "text/plain") return { error: "Sube el texto como archivo .txt (o pégalo en el cuadro)." };
    text = await file.text();
  }
  if (text.length > MAX_TEXT) return { error: "El texto es demasiado largo (máximo 5 MB)." };
  const articles = parseLawText(text);
  if (articles.length < 3) return { error: "No encontré artículos en ese texto. Copia el texto completo desde el SCIJ (que incluya «ARTÍCULO 1.-…»)." };
  const sourceUrl = optStr(formData, "sourceUrl");
  if (sourceUrl && !/^https:\/\/[^\s]+$/.test(sourceUrl)) return { error: "El enlace de origen debe empezar por https://" };
  const retrievedOn = str(formData, "retrievedOn") || todayISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(retrievedOn) || retrievedOn > todayISO()) return { error: "La fecha de la copia no es válida." };
  await replaceLawText({
    normKey: norm.key,
    title: norm.name,
    versionLabel: optStr(formData, "versionLabel")?.slice(0, 120) ?? null,
    sourceUrl,
    retrievedOn,
    articles,
    userId: user.id,
  });
  revalidatePath("/normativa");
  revalidatePath(`/normativa/${norm.key}`);
  return { ok: `${norm.name}: ${articles.length} artículos cargados.` };
}
