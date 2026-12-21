import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents, videoRooms, type VideoRoom } from "@/db/schema";
import { MAX_VIEW_BYTES } from "@/lib/doc-viewer";
import { canPresentName, presentKind, type Presenting } from "@/lib/video-present-core";

/** Deja de presentar (y reinicia la página). */
export async function clearPresenting(roomId: number): Promise<boolean> {
  const r = await db
    .update(videoRooms)
    .set({ presentingDocumentId: null, presentingPage: 1, presentingSince: null })
    .where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta")))
    .returning({ id: videoRooms.id });
  return r.length > 0;
}

/** Lo que se está presentando ahora (con el nombre del documento), o null. */
export async function presentingOf(room: Pick<VideoRoom, "presentingDocumentId" | "presentingPage" | "presentingSince" | "matterId">): Promise<Presenting | null> {
  if (!room.presentingDocumentId || !room.presentingSince) return null;
  const [doc] = await db
    .select({ name: documents.name })
    .from(documents)
    .where(and(eq(documents.id, room.presentingDocumentId), eq(documents.matterId, room.matterId)))
    .limit(1);
  if (!doc || !canPresentName(doc.name)) return null;
  return { documentId: room.presentingDocumentId, name: doc.name, kind: presentKind(doc.name), page: room.presentingPage, since: room.presentingSince.toISOString() };
}

/** Documentos del expediente de la cita que se pueden presentar (PDF e imágenes que se puedan ver en pantalla). */
export async function listPresentable(matterId: number) {
  const rows = await db
    .select({ id: documents.id, name: documents.name, category: documents.category, sizeBytes: documents.sizeBytes })
    .from(documents)
    .where(eq(documents.matterId, matterId))
    .orderBy(desc(documents.createdAt))
    .limit(200);
  return rows.filter((d) => canPresentName(d.name) && d.sizeBytes <= MAX_VIEW_BYTES).slice(0, 100);
}
