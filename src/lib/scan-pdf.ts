/**
 * Une fotos de páginas (JPEG o PNG) en un PDF, una imagen por página A4 ajustada al margen.
 */
import { PDFDocument } from "pdf-lib";

export const MAX_SCAN_PAGES = 20;
export const MAX_SCAN_PAGE_BYTES = 6 * 1024 * 1024;
export const MAX_SCAN_TOTAL_BYTES = 24 * 1024 * 1024;

export type ImageKind = "jpg" | "png";

export function imageKind(b: Uint8Array): ImageKind | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  return null;
}

export class ScanError extends Error {}

export async function buildScanPdf(pages: Uint8Array[], title: string): Promise<Uint8Array> {
  if (pages.length === 0) throw new ScanError("Toma al menos una foto.");
  if (pages.length > MAX_SCAN_PAGES) throw new ScanError(`Máximo ${MAX_SCAN_PAGES} páginas por documento.`);
  const total = pages.reduce((s, p) => s + p.byteLength, 0);
  if (total > MAX_SCAN_TOTAL_BYTES) throw new ScanError("Las fotos pesan demasiado en conjunto. Divide el documento en dos.");
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setProducer("Gestión del bufete");
  const [W, H, M] = [595.28, 841.89, 18];
  for (const [i, bytes] of pages.entries()) {
    if (bytes.byteLength > MAX_SCAN_PAGE_BYTES) throw new ScanError(`La página ${i + 1} es demasiado grande.`);
    const kind = imageKind(bytes);
    if (!kind) throw new ScanError(`La página ${i + 1} no es una foto JPEG o PNG.`);
    let img;
    try {
      img = kind === "jpg" ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    } catch {
      throw new ScanError(`No se pudo leer la foto de la página ${i + 1}.`);
    }
    // Página A4 en la orientación de la foto.
    const landscape = img.width > img.height;
    const [pw, ph] = landscape ? [H, W] : [W, H];
    const scale = Math.min((pw - 2 * M) / img.width, (ph - 2 * M) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    const page = doc.addPage([pw, ph]);
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return doc.save();
}
