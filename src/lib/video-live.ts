import "server-only";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { documents, events, matterNotes, matters, users, videoRooms, type VideoRoom } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/assistant-commands";
import { AREA_LABELS, notePreview, type LiveContent, type LiveSpec } from "@/lib/video-live-core";

/** Deja de mostrar la vista del expediente. */
export async function clearLive(roomId: number): Promise<boolean> {
  const r = await db
    .update(videoRooms)
    .set({ liveView: null, liveSince: null })
    .where(and(eq(videoRooms.id, roomId), eq(videoRooms.status, "abierta")))
    .returning({ id: videoRooms.id });
  return r.length > 0;
}

/** Lo que se está mostrando (validado otra vez al leerlo de la base), o null. */
export function liveSpecOf(room: Pick<VideoRoom, "liveView" | "liveSince">): LiveSpec | null {
  if (!room.liveView || !room.liveSince) return null;
  const sections = room.liveView.sections.filter((s): s is LiveSpec["sections"][number] => s === "resumen" || s === "plazos" || s === "documentos" || s === "notas");
  return sections.length ? { sections, noteIds: room.liveView.noteIds } : null;
}

const iso = (d: Date) => d.toISOString();

/**
 * Arma lo que ve el cliente: SOLO las partes elegidas y SOLO de este expediente. Nunca incluye la descripción interna,
 * la contraparte, honorarios, facturas, el autor de las notas ni el contenido de los documentos.
 */
export async function liveContent(room: Pick<VideoRoom, "matterId">, spec: LiveSpec): Promise<LiveContent | null> {
  const [m] = await db
    .select({ number: matters.number, title: matters.title, area: matters.area, court: matters.court, caseNumber: matters.courtCaseNumber, status: matters.status, lawyer: users.name })
    .from(matters)
    .leftJoin(users, eq(users.id, matters.responsibleId))
    .where(eq(matters.id, room.matterId))
    .limit(1);
  if (!m) return null;
  const out: LiveContent = { matterNumber: m.number };
  if (spec.sections.includes("resumen")) {
    out.resumen = { number: m.number, title: m.title, area: AREA_LABELS[m.area] ?? m.area, court: m.court, caseNumber: m.caseNumber, status: STATUS_LABELS[m.status] ?? m.status, lawyer: m.lawyer };
  }
  if (spec.sections.includes("plazos")) {
    const from = new Date(Date.now() - 60 * 60 * 1000);
    const rows = await db
      .select({ title: events.title, kind: events.kind, startsAt: events.startsAt, location: events.location })
      .from(events)
      .where(and(eq(events.matterId, room.matterId), gte(events.startsAt, from)))
      .orderBy(asc(events.startsAt))
      .limit(12);
    out.plazos = rows.map((r) => ({ title: r.title, kind: r.kind, startsAt: iso(r.startsAt), location: r.location }));
  }
  if (spec.sections.includes("documentos")) {
    const rows = await db
      .select({ name: documents.name, category: documents.category, at: documents.createdAt })
      .from(documents)
      .where(eq(documents.matterId, room.matterId))
      .orderBy(desc(documents.id))
      .limit(30);
    out.documentos = rows.map((r) => ({ name: r.name, category: r.category ?? "", date: iso(r.at) }));
  }
  if (spec.sections.includes("notas") && spec.noteIds.length) {
    const rows = await db
      .select({ id: matterNotes.id, body: matterNotes.body, at: matterNotes.createdAt })
      .from(matterNotes)
      .where(and(eq(matterNotes.matterId, room.matterId), inArray(matterNotes.id, spec.noteIds)))
      .orderBy(asc(matterNotes.id));
    out.notas = rows.map((r) => ({ id: r.id, date: iso(r.at), body: r.body }));
  }
  return out;
}

/** Las notas del expediente para elegir cuáles mostrar (solo las ve la abogada). */
export async function pickableNotes(matterId: number): Promise<{ id: number; date: string; preview: string }[]> {
  const rows = await db.select({ id: matterNotes.id, body: matterNotes.body, at: matterNotes.createdAt }).from(matterNotes).where(eq(matterNotes.matterId, matterId)).orderBy(desc(matterNotes.id)).limit(30);
  return rows.map((r) => ({ id: r.id, date: iso(r.at), preview: notePreview(r.body) }));
}
