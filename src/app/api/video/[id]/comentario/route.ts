import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { videoComments } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { MAX_COMMENTS_PER_ROOM, cleanComment } from "@/lib/video-comments-core";
import { guard, json, readJson } from "@/lib/video-http";
import { presentingOf } from "@/lib/video-present";

export const dynamic = "force-dynamic";

/** El cliente deja un comentario corto sobre lo que se le está presentando. La abogada lo ve en la sala y queda en la nota de cierre. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { host: false });
  if ("res" in g) return g.res;
  const { room } = g.actor;
  const body = await readJson<{ text?: unknown }>(req);
  const text = body ? cleanComment(body.text) : null;
  if (!text) return json({ error: "Escribe un comentario de hasta 300 caracteres." }, 400);
  if (await consumeQuota(`cmt|${room.id}`, 30, 10)) return json({ error: "Demasiados comentarios. Espera un momento." }, 429);
  const [n] = await db.select({ c: count() }).from(videoComments).where(eq(videoComments.roomId, room.id));
  if ((n?.c ?? 0) >= MAX_COMMENTS_PER_ROOM) return json({ error: "Ya se enviaron muchos comentarios en esta cita." }, 429);
  const p = room.presentingDocumentId ? await presentingOf(room) : null;
  await db.insert(videoComments).values({ roomId: room.id, docName: p?.name ?? null, page: p ? p.page : null, body: text });
  const { ip } = await requestMeta();
  await logSecurityEvent("video_comentario_cliente", { ip, detail: `Cita #${room.id}` });
  return json({ ok: true });
}
