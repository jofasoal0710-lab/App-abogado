import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videoRecordingParts, videoRecordings } from "@/db/schema";
import { deleteFile, saveServerFile } from "@/lib/storage";
import { CHUNK_MAX_BYTES, checkChunk, maxRecordingBytes } from "@/lib/video-core";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * Un trozo de la grabación (cada ~5 s). Solo se acepta mientras el cliente mantenga el permiso: si lo retiró, o
 * la grabación ya se cerró, el trozo se rechaza (409) y el navegador deja de grabar. Reenviar un trozo ya
 * recibido no es un error (la red pudo cortarse antes de la respuesta).
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string; rid: string }> }) {
  const { id, rid } = await ctx.params;
  const g = await guard(id, req, { guest: false });
  if ("res" in g || g.actor.side !== "host") return "res" in g ? g.res : json({ error: "No permitido" }, 403);
  const { room } = g.actor;
  const recId = Number(rid);
  if (!Number.isInteger(recId) || room.activeRecordingId !== recId || room.consentState !== "aceptado") {
    return json({ error: "No hay consentimiento vigente para grabar.", stop: true }, 409);
  }
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > CHUNK_MAX_BYTES) return json({ error: "Trozo demasiado grande." }, 413);
  const seq = Number(req.headers.get("x-seq"));
  const data = Buffer.from(await req.arrayBuffer());

  const [rec] = await db.select().from(videoRecordings).where(and(eq(videoRecordings.id, recId), eq(videoRecordings.roomId, room.id), eq(videoRecordings.status, "grabando"))).limit(1);
  if (!rec) return json({ error: "La grabación ya se cerró.", stop: true }, 409);
  const check = checkChunk({ seq, nextSeq: rec.nextSeq, size: data.length, totalSoFar: rec.sizeBytes, maxTotal: maxRecordingBytes() });
  if (!check.ok) return json({ error: check.error, stop: check.status === 413 }, check.status);
  if (seq < rec.nextSeq) return json({ next: rec.nextSeq, size: rec.sizeBytes });

  const key = await saveServerFile(data, "trozo.bin", "application/octet-stream");
  // Se registra solo si la grabación sigue abierta y este era el trozo esperado; si en medio se retiró el permiso
  // (y la grabación se cerró), el trozo se descarta y no entra en el archivo.
  const rows = await db
    .update(videoRecordings)
    .set({ nextSeq: seq + 1, sizeBytes: sql`${videoRecordings.sizeBytes} + ${data.length}` })
    .where(and(eq(videoRecordings.id, recId), eq(videoRecordings.status, "grabando"), eq(videoRecordings.nextSeq, seq)))
    .returning({ size: videoRecordings.sizeBytes });
  if (!rows[0]) {
    await deleteFile(key).catch(() => {});
    return json({ error: "La grabación ya se cerró.", stop: true }, 409);
  }
  await db.insert(videoRecordingParts).values({ recordingId: recId, seq, storageKey: key, sizeBytes: data.length });
  return json({ next: seq + 1, size: rows[0].size });
}
