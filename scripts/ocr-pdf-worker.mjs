#!/usr/bin/env node
/**
 * Proceso aparte para leer el texto de un PDF ESCANEADO (solo imágenes): dibuja cada página y la pasa por OCR.
 * Corre fuera del servidor web para que su memoria no afecte a la app. Lee el PDF por la entrada estándar y
 * escribe un JSON {"text": "...", "pages": N, "read": M} por la salida estándar. Sin red ni servicios externos.
 *   uso: node scripts/ocr-pdf-worker.mjs <maxPaginas> <rutaIdioma> < archivo.pdf
 */
import path from "node:path";

const maxPages = Math.max(1, Math.min(20, Number(process.argv[2]) || 6));
const langPath = process.argv[3] || path.join(process.cwd(), "node_modules", "@tesseract.js-data", "spa", "4.0.0_best_int");

async function readStdin() {
  const chunks = [];
  let n = 0;
  for await (const c of process.stdin) {
    n += c.length;
    if (n > 25 * 1024 * 1024) throw new Error("PDF demasiado grande");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

const data = await readStdin();
const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
const { createWorker } = await import("tesseract.js");
const pdf = await getDocumentProxy(new Uint8Array(data));
const total = pdf.numPages;
const worker = await createWorker("spa", 1, { langPath, gzip: true, cacheMethod: "none" });
const parts = [];
let read = 0;
try {
  for (let i = 1; i <= Math.min(total, maxPages); i++) {
    const png = await renderPageAsImage(pdf, i, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
    const r = await worker.recognize(Buffer.from(png));
    parts.push(r.data.text ?? "");
    read++;
  }
} finally {
  await worker.terminate().catch(() => null);
}
process.stdout.write(JSON.stringify({ text: parts.join("\n\n"), pages: total, read, maxRssMb: Math.round(process.resourceUsage().maxRSS / 1024) }));
process.exit(0);
