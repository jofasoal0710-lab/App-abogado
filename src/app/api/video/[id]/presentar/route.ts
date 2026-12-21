import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents, matters, videoRooms } from "@/db/schema";
import { MAX_VIEW_BYTES } from "@/lib/doc-viewer";
import { consumeQuota } from "@/lib/rate-limit";
import { logRead } from "@/lib/read-audit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { clearPresenting } from "@/lib/video-present";
import { canPresentName, pageNumber } from "@/lib/video-present-core";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * La abogada empieza, cambia de página o deja de presentar un documento del expediente de la cita.
 * Solo ella (con acceso al expediente) y solo documentos de ESE expediente. El cliente nunca puede llamar aquí.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g) return g.res;
  const { actor } = g;
  if (actor.side !== "host") return json({ error: "No permitido" }, 403);
  const body = await readJson<{ documentId?: unknown; page?: unknown }>(req);
  if (!body) return json({ error: "Petición no válida." }, 400);
  if (await consumeQuota(`pres|${actor.room.id}`, 300, 10)) return json({ error: "Demasiados cambios. Espera un momento." }, 429);
  const { ip } = await requestMeta();
  const room = actor.room;

  // Dejar de presentar.
  if (body.documentId === null) {
    const was = !!room.presentingDocumentId;
    await clearPresenting(room.id);
    if (was) await logSecurityEvent("video_presentacion_detenida", { actorId: actor.user.id, ip, detail: `Cita #${room.id} · expediente #${room.matterId}` });
    return json({ ok: true });
  }

  // Solo cambiar de página.
  if (body.documentId === undefined) {
    const page = pageNumber(body.page);
    if (page === null || !room.presentingDocumentId) return json({ error: "No hay nada que presentar o la página no es válida." }, 400);
    await db.update(videoRooms).set({ presentingPage: page }).where(and(eq(videoRooms.id, room.id), eq(videoRooms.status, "abierta")));
    return json({ ok: true, page });
  }

  // Empezar con un documento.
  const docId = body.documentId;
  if (typeof docId !== "number" || !Number.isInteger(docId)) return json({ error: "Documento no válido." }, 400);
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, docId), eq(documents.matterId, room.matterId))).limit(1);
  if (!doc) return json({ error: "Ese documento no es de este expediente." }, 404);
  if (!canPresentName(doc.name)) return json({ error: "Solo se pueden presentar PDF e imágenes." }, 415);
  if (doc.sizeBytes > MAX_VIEW_BYTES) return json({ error: "El documento es demasiado grande para presentarlo." }, 413);
  const page = body.page === undefined ? 1 : pageNumber(body.page);
  if (page === null) return json({ error: "La página no es válida." }, 400);

  const since = new Date();
  await db.update(videoRooms).set({ presentingDocumentId: doc.id, presentingPage: page, presentingSince: since, liveView: null, liveSince: null }).where(and(eq(videoRooms.id, room.id), eq(videoRooms.status, "abierta")));
  const [m] = await db.select({ number: matters.number }).from(matters).where(eq(matters.id, room.matterId)).limit(1);
  await logSecurityEvent("video_presentacion_iniciada", { actorId: actor.user.id, ip, detail: `Cita #${room.id} · expediente ${m?.number ?? room.matterId} · «${doc.name}» (#${doc.id})` });
  await logRead(actor.user, { matterId: room.matterId, kind: "documento", detail: `Presentó «${doc.name}» al cliente en una cita en video` });
  return json({ ok: true, page, since: since.toISOString() });
}
