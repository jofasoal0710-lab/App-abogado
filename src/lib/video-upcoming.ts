import "server-only";
import { and, asc, eq, gte, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { matters, videoRooms } from "@/db/schema";
import { matterAccessSql } from "./access";
import type { AccessUser } from "./access-rules";
import { can } from "./permissions";
import { startsSoon, UPCOMING_WINDOW_MIN } from "./video-sched";

export type UpcomingCall = {
  id: number;
  matterId: number;
  title: string;
  scheduledAt: Date;
  durationMinutes: number;
  confirmation: string;
  note: string | null;
  number: string;
  matterTitle: string;
  guestHere: boolean;
};

/** Citas en video programadas por esta persona para las próximas 48 horas (o en curso), de expedientes a los que aún tiene acceso. */
export async function upcomingCalls(user: AccessUser & { id: number }, now = new Date()): Promise<UpcomingCall[]> {
  if (!can(user, "videocitas.usar")) return [];
  const rows = await db
    .select({
      id: videoRooms.id,
      matterId: videoRooms.matterId,
      title: videoRooms.title,
      scheduledAt: videoRooms.scheduledAt,
      durationMinutes: videoRooms.durationMinutes,
      status: videoRooms.status,
      confirmation: videoRooms.guestConfirmation,
      note: videoRooms.guestNote,
      number: matters.number,
      matterTitle: matters.title,
      guestSeenAt: videoRooms.guestSeenAt,
    })
    .from(videoRooms)
    .innerJoin(matters, eq(matters.id, videoRooms.matterId))
    .where(
      and(
        eq(videoRooms.createdById, user.id),
        eq(videoRooms.status, "abierta"),
        isNotNull(videoRooms.scheduledAt),
        gte(videoRooms.scheduledAt, new Date(now.getTime() - 5 * 3600_000)),
        lte(videoRooms.scheduledAt, new Date(now.getTime() + UPCOMING_WINDOW_MIN * 60_000)),
        matterAccessSql(user, videoRooms.matterId),
      ),
    )
    .orderBy(asc(videoRooms.scheduledAt))
    .limit(10);
  return rows
    .filter((r) => startsSoon({ scheduledAt: r.scheduledAt, durationMinutes: r.durationMinutes, status: r.status }, now))
    .map((r) => ({
      id: r.id,
      matterId: r.matterId,
      title: r.title,
      scheduledAt: r.scheduledAt!,
      durationMinutes: r.durationMinutes,
      confirmation: r.confirmation,
      note: r.note,
      number: r.number,
      matterTitle: r.matterTitle,
      guestHere: !!r.guestSeenAt && now.getTime() - r.guestSeenAt.getTime() < 25_000,
    }));
}
