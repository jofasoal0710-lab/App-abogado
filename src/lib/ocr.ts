import "server-only";
import { spawn } from "node:child_process";
import path from "node:path";

/**
 * Reconocimiento de texto (OCR) de fotos de documentos, en el propio servidor y sin servicios externos.
 * Es OPCIONAL y viene apagado: se activa con OCR_ENABLED=1. Pensado para fotos (JPG, PNG, WebP) hechas con
 * el teléfono; un PDF escaneado no se procesa (habría que dibujar sus páginas y gastaría demasiada memoria).
 * Por cuidado con la memoria, se procesa una imagen a la vez y el motor se cierra al terminar.
 */
export const OCR_MAX_BYTES = 8 * 1024 * 1024;
export const OCR_TIMEOUT_MS = 45_000;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function ocrEnabled(): boolean {
  return process.env.OCR_ENABLED === "1";
}

export function isOcrImage(mime: string | null | undefined): boolean {
  return !!mime && IMAGE_TYPES.has(mime.toLowerCase());
}

let chain: Promise<unknown> = Promise.resolve();

export const OCR_PDF_MAX_BYTES = 25 * 1024 * 1024;
export const OCR_PDF_TIMEOUT_MS = 120_000;
/** Páginas que se leen de un PDF escaneado (el resto no se indexa). */
export function ocrPdfMaxPages(): number {
  const n = Number(process.env.OCR_PDF_MAX_PAGES);
  return Number.isFinite(n) && n >= 1 ? Math.min(20, Math.floor(n)) : 6;
}

export function isPdfMime(mime: string | null | undefined): boolean {
  return !!mime && mime.toLowerCase() === "application/pdf";
}

/**
 * Lee el texto de un PDF escaneado en un PROCESO APARTE (scripts/ocr-pdf-worker.mjs), con tope de memoria y de
 * tiempo, para que el servidor web no crezca. Devuelve null si el OCR está apagado, el PDF no sirve o tarda demasiado.
 */
export function ocrPdf(data: Buffer): Promise<string | null> {
  if (!ocrEnabled() || data.length === 0 || data.length > OCR_PDF_MAX_BYTES) return Promise.resolve(null);
  const run = chain.then(() => runPdfWorker(data)).catch(() => null);
  chain = run;
  return run;
}

function runPdfWorker(data: Buffer): Promise<string | null> {
  return new Promise((resolve) => {
    const script = path.join(process.cwd(), "scripts", "ocr-pdf-worker.mjs");
    const child = spawn(process.execPath, ["--max-old-space-size=256", script, String(ocrPdfMaxPages())], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, NODE_ENV: "production" } });
    let out = "";
    let done = false;
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(null);
    }, OCR_PDF_TIMEOUT_MS);
    child.stdout.on("data", (c) => {
      out += c;
      if (out.length > 2_000_000) {
        child.kill("SIGKILL");
        finish(null);
      }
    });
    child.on("error", () => finish(null));
    child.on("close", (code) => {
      if (code !== 0) return finish(null);
      try {
        const j = JSON.parse(out) as { text?: unknown };
        finish(typeof j.text === "string" ? j.text : null);
      } catch {
        finish(null);
      }
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(data);
  });
}

/** Lee el texto de una imagen. Devuelve null si el OCR está apagado, el archivo no sirve o tarda demasiado. */
export function ocrImage(data: Buffer, mime: string): Promise<string | null> {
  if (!ocrEnabled() || !isOcrImage(mime) || data.length === 0 || data.length > OCR_MAX_BYTES) return Promise.resolve(null);
  // En fila: nunca dos motores a la vez.
  const run = chain.then(() => recognize(data)).catch(() => null);
  chain = run;
  return run;
}

async function recognize(data: Buffer): Promise<string | null> {
  const { createWorker } = await import("tesseract.js");
  const langPath = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "spa", "4.0.0_best_int");
  const worker = await createWorker("spa", 1, { langPath, gzip: true, cacheMethod: "none" });
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      worker.recognize(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("OCR: tiempo agotado")), OCR_TIMEOUT_MS);
      }),
    ]);
    return result.data.text ?? null;
  } finally {
    if (timer) clearTimeout(timer);
    await worker.terminate().catch(() => null);
  }
}
