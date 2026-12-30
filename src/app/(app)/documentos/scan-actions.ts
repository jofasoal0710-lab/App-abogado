"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { str, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { indexSoon } from "@/lib/document-index";
import { sanitizeFilename } from "@/lib/file-types";
import { MAX_SCAN_PAGES, ScanError, buildScanPdf } from "@/lib/scan-pdf";
import { deleteFile, saveServerFile } from "@/lib/storage";

/** Fotos de páginas tomadas con el teléfono → un PDF en los documentos del expediente. */
export async function saveScanAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await getWritableMatter(user, matterId))) return { error: ACCESS_DENIED };
  const files = formData.getAll("page").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: "Toma al menos una foto." };
  if (files.length > MAX_SCAN_PAGES) return { error: `Máximo ${MAX_SCAN_PAGES} páginas por documento.` };

  const base = str(formData, "name").replace(/\.pdf$/i, "").trim().slice(0, 100) || "Documento escaneado";
  const name = sanitizeFilename(`${base}.pdf`);
  let pdf: Uint8Array;
  try {
    pdf = await buildScanPdf(await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer()))), base);
  } catch (e) {
    if (e instanceof ScanError) return { error: e.message };
    throw e;
  }
  const storageKey = await saveServerFile(Buffer.from(pdf), name, "application/pdf");
  try {
    const [doc] = await db
      .insert(documents)
      .values({ matterId, name, category: "Escaneo", mimeType: "application/pdf", sizeBytes: pdf.byteLength, storageKey, uploadedById: user.id })
      .returning({ id: documents.id });
    indexSoon([doc.id]);
  } catch (err) {
    await deleteFile(storageKey);
    throw err;
  }
  revalidatePath("/documentos");
  revalidatePath(`/expedientes/${matterId}`, "layout");
  return { ok: `«${name}» guardado con ${files.length} ${files.length === 1 ? "página" : "páginas"}.` };
}
