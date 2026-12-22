import "server-only";
import { eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { readDocumentText } from "./demand-db";
import { isOcrImage, isPdfMime, ocrEnabled, ocrImage, ocrPdf } from "./ocr";
import { readStoredFile } from "./storage";

/** Hasta cuánto texto se guarda por documento (suficiente para buscar; el archivo sigue entero). */
const MAX_TEXT = 200_000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type TextStatus = "leido" | "sin_texto" | "sin_texto_ocr" | "no_legible" | "error";

/** Limpia el texto para guardarlo: sin caracteres nulos ni espacios repetidos. */
export function cleanIndexText(text: string): string {
  return text
    .replace(/\u0000/g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);
}

/**
 * Lee el texto de un documento y lo guarda para la búsqueda. Todo en el servidor, sin servicios externos.
 * Un PDF escaneado (solo imágenes) queda como «sin_texto»; un formato que no es texto (imagen, Excel…),
 * como «no_legible».
 */
export async function indexDocument(id: number): Promise<TextStatus | null> {
  const [d] = await db.select({ storageKey: documents.storageKey, mimeType: documents.mimeType }).from(documents).where(eq(documents.id, id));
  if (!d) return null;
  let status: TextStatus;
  let text: string | null = null;
  try {
    const data = await readStoredFile(d.storageKey, MAX_FILE_BYTES);
    if (!data) status = "error";
    else {
      let r = await readDocumentText(data, d.mimeType);
      // Fotos de documentos: si el OCR está activado, se lee el texto de la imagen.
      if (!r && ocrEnabled() && isOcrImage(d.mimeType)) {
        const ocr = await ocrImage(data, d.mimeType);
        if (ocr !== null) r = { text: ocr } as NonNullable<typeof r>;
      }
      if (!r) status = "no_legible";
      else {
        text = cleanIndexText(r.text);
        status = text.replace(/\s/g, "").length >= 20 ? "leido" : "sin_texto";
        // PDF escaneado (sin texto propio): si el OCR está activado, se dibujan sus páginas y se leen en un proceso aparte.
        if (status === "sin_texto" && ocrEnabled() && isPdfMime(d.mimeType)) {
          const ocr = await ocrPdf(data);
          const t = ocr === null ? "" : cleanIndexText(ocr);
          if (t.replace(/\s/g, "").length >= 20) {
            text = t;
            status = "leido";
          } else status = "sin_texto_ocr";
        }
        if (status !== "leido") text = null;
      }
    }
  } catch (err) {
    console.error(`[documentos] No se pudo leer el texto del documento ${id}:`, err);
    status = "error";
  }
  await db.update(documents).set({ contentText: text, textStatus: status }).where(eq(documents.id, id));
  return status;
}

/** Lee el texto de los documentos que aún no se han leído (los subidos antes de esta función). */
export async function indexPendingDocuments(limit = 15, budgetMs = 8000): Promise<number> {
  const start = Date.now();
  const rows = await db.select({ id: documents.id }).from(documents).where(isNull(documents.textStatus)).orderBy(sql`${documents.id} desc`).limit(limit);
  let n = 0;
  for (const r of rows) {
    if (Date.now() - start > budgetMs) break;
    await indexDocument(r.id);
    n++;
  }
  return n;
}

/**
 * Con el OCR recién activado, las fotos «no legibles» y los PDF escaneados «sin texto» se vuelven a poner en cola.
 * Es idempotente: una vez leídas pasan a «leido» o «sin_texto» y no se vuelven a encolar.
 */
export async function requeueImagesForOcr(): Promise<number> {
  if (!ocrEnabled()) return 0;
  const r = await db
    .update(documents)
    .set({ textStatus: null })
    .where(sql`(${documents.textStatus} = 'no_legible' and ${documents.mimeType} in ('image/jpeg','image/png','image/webp')) or (${documents.textStatus} = 'sin_texto' and ${documents.mimeType} = 'application/pdf')`)
    .returning({ id: documents.id });
  return r.length;
}

export async function pendingDocumentCount(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(documents).where(isNull(documents.textStatus));
  return r?.n ?? 0;
}

/** Condición «el nombre o el texto del documento contiene estas palabras» (búsqueda en español). */
export function documentTextMatch(q: string) {
  return sql`${documents}.search @@ websearch_to_tsquery('spanish', ${q})`;
}

/** Trozo del texto donde aparecen las palabras buscadas, con [[ ]] alrededor de cada coincidencia. */
export function documentSnippet(q: string) {
  return sql<string | null>`case when ${documents.contentText} is null then null else ts_headline('spanish', left(${documents.contentText}, 60000), websearch_to_tsquery('spanish', ${q}), 'StartSel=[[, StopSel=]], MaxWords=22, MinWords=8, MaxFragments=1') end`;
}


/** Lee el texto después de responder (no hace esperar a quien sube el archivo). */
export function indexSoon(ids: number[]) {
  if (!ids.length) return;
  void import("next/server")
    .then(({ after }) =>
      after(async () => {
        for (const id of ids) await indexDocument(id).catch(() => null);
      }),
    )
    .catch(() => {
      for (const id of ids) void indexDocument(id).catch(() => null);
    });
}
