import "server-only";
import { asc, eq, and, gte, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, matters, securityEvents, videoComments, videoRecordings, videoRooms, type VideoRoom } from "@/db/schema";
import { config } from "./config";
import { appLocale } from "./locale";
import { buildSimplePdf } from "./simple-pdf";
import { presentedLines } from "./video-present-core";
import { roomReportInput, type RoomReportData } from "./video-report-core";
import { summaryText } from "./video-sched";

/** Datos del resumen de una cita ya terminada. `summary` es el texto (editado por la abogada); sin él, el armado con sus notas. */
export async function loadRoomReport(room: VideoRoom, lawyer: string, summary?: string | null): Promise<RoomReportData | null> {
  if (room.status !== "finalizada" || !room.startedAt || !room.endedAt) return null;
  const [m] = await db.select({ number: matters.number, title: matters.title, clientName: clients.name, clientType: clients.type }).from(matters).innerJoin(clients, eq(clients.id, matters.clientId)).where(eq(matters.id, room.matterId)).limit(1);
  if (!m) return null;
  const recs = await db.select({ d: videoRecordings.documentId }).from(videoRecordings).where(eq(videoRecordings.roomId, room.id));
  const events = await db
    .select({ at: securityEvents.at, kind: securityEvents.kind, detail: securityEvents.detail })
    .from(securityEvents)
    .where(and(inArray(securityEvents.kind, ["video_presentacion_iniciada", "video_pantalla_iniciada", "video_vista_iniciada"]), like(securityEvents.detail, `Cita #${room.id} ·%`), gte(securityEvents.at, room.startedAt)))
    .orderBy(asc(securityEvents.at));
  const comments = await db.select().from(videoComments).where(eq(videoComments.roomId, room.id)).orderBy(asc(videoComments.id));
  const loc = appLocale();
  const time = (d: Date) => d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ");
  const first = m.clientType === "persona" ? m.clientName.trim().split(/\s+/)[0] : "";
  return {
    firmName: config.firmName,
    firmLines: [config.firmTaxId, config.firmAddress].filter((x): x is string => !!x),
    title: room.title,
    matterNumber: m.number,
    matterTitle: m.title,
    lawyer,
    guest: room.guestName,
    startedAt: room.startedAt,
    minutes: Math.max(1, Math.round((room.endedAt.getTime() - room.startedAt.getTime()) / 60_000)),
    recorded: recs.some((r) => r.d),
    shown: presentedLines(events, time),
    comments: comments.map((c) => ({ id: c.id, at: c.at, docName: c.docName, page: c.page, body: c.body })),
    summary: (summary ?? "").trim() || summaryText({ guest: first || null, lawyer, firm: config.firmName, when: room.startedAt, notes: room.notes ?? "" }),
    locale: loc,
  };
}

export async function roomReportPdf(data: RoomReportData): Promise<Buffer> {
  return Buffer.from(await buildSimplePdf(roomReportInput(data)));
}

export async function roomOf(id: number): Promise<VideoRoom | null> {
  const [r] = await db.select().from(videoRooms).where(eq(videoRooms.id, id)).limit(1);
  return r ?? null;
}
