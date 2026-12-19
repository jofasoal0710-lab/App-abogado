import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videoRooms } from "@/db/schema";
import { stopActiveRecording } from "@/lib/video";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** El cliente sale de la cita: libera su lugar y, si se estaba grabando, la grabación se corta. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { host: false });
  if ("res" in g) return g.res;
  const { room } = g.actor;
  await stopActiveRecording(room.id, { event: "detenida", side: "guest", consent: "ninguno", userId: null });
  await db.update(videoRooms).set({ guestPeerId: null, guestSeenAt: null }).where(eq(videoRooms.id, room.id));
  return json({ ok: true });
}
