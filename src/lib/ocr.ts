import "server-only";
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
