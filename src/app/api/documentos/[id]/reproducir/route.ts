import { and, eq } from "drizzle-orm";
import { Readable } from "node:stream";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { viewKind } from "@/lib/doc-viewer";
import { openFileRange, presignInline, storageDriver } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Reproduce una grabación de cita en video dentro de la propia página del documento, con saltos (Range). Solo para
 * documentos de video del expediente al que se tiene acceso; el tipo sale de la base de datos, nunca del cliente.
 * (La lectura se registra al abrir la página del visor, no en cada tramo que pide el navegador.)
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("No encontrado", { status: 404 });
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), matterAccessSql(user, documents.matterId))).limit(1);
  if (!doc) return new Response("No encontrado", { status: 404 });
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
