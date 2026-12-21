import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { serveInlineDocument } from "@/lib/doc-inline";
import { guestMayAct, hostIsFresh } from "@/lib/video";
import { PRESENT_HOST_FRESH_MS } from "@/lib/video-present-core";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/**
 * El documento que la abogada está presentando. El cliente SOLO puede ver este: el de ahora, mientras ella siga
 * en la sala y el enlace de la cita siga vigente. Cualquier otro documento, o con la presentación detenida, responde «no encontrado».
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guestNeedsPeer: false });
  if ("res" in g) return g.res;
  const { actor } = g;
  const url = new URL(req.url);
  if (actor.side === "guest" && !guestMayAct(actor.room, url.searchParams.get("p"))) return json({ error: "No encontrado" }, 404);
  const wanted = Number(url.searchParams.get("d"));
  if (!Number.isInteger(wanted) || actor.room.presentingDocumentId !== wanted) return json({ error: "No encontrado" }, 404);
  if (actor.side === "guest" && !hostIsFresh(actor.room, new Date(), PRESENT_HOST_FRESH_MS)) return json({ error: "No encontrado" }, 404);
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, wanted), eq(documents.matterId, actor.room.matterId))).limit(1);
  if (!doc) return json({ error: "No encontrado" }, 404);
  return serveInlineDocument(doc);
}
