import "server-only";
import { Readable } from "node:stream";
import type { documents } from "@/db/schema";
import { viewKind } from "@/lib/doc-viewer";
import { openFileRange, presignInline, storageDriver } from "@/lib/storage";

/**
 * Sirve una grabación de cita en video con saltos (Range). Quien llama ya comprobó que la persona puede verla;
 * aquí solo se valida que el documento sea de verdad un video y se entrega el archivo.
 */
export async function serveRecording(req: Request, doc: typeof documents.$inferSelect): Promise<Response> {
  if (viewKind(doc.name) !== "video" || !["video/webm", "video/mp4"].includes(doc.mimeType)) return new Response("Este tipo de documento no se reproduce así", { status: 415 });

  const common = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (storageDriver() === "s3") {
    const url = await presignInline(doc.storageKey, doc.mimeType);
    return new Response(null, { status: 302, headers: { ...common, Location: url } });
  }

  const size = doc.sizeBytes;
  let start = 0;
  let end = size - 1;
  const range = req.headers.get("range");
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === "" && m[2] === "")) return new Response(null, { status: 416, headers: { ...common, "Content-Range": `bytes */${size}` } });
    if (m[1] === "") {
      start = Math.max(0, size - Number(m[2])); // últimos N bytes
    } else {
      start = Number(m[1]);
      if (m[2] !== "") end = Math.min(end, Number(m[2]));
    }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...common, "Content-Range": `bytes */${size}` } });
  }
  try {
    const stream = openFileRange(doc.storageKey, start, end);
    await new Promise<void>((resolve, reject) => {
      stream.once("open", () => resolve());
      stream.once("error", reject);
    });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: range ? 206 : 200,
      headers: {
        ...common,
        "Content-Type": doc.mimeType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
      },
    });
  } catch {
    return new Response("El archivo no está disponible", { status: 410 });
  }
}
