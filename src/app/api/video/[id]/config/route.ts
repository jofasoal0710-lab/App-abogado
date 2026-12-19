import { parseIceServers } from "@/lib/video-core";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** Servidores STUN/TURN que usan los navegadores (VIDEO_ICE_SERVERS; por defecto, STUN público). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guestNeedsPeer: false });
  if ("res" in g) return g.res;
  return json({ iceServers: parseIceServers(process.env.VIDEO_ICE_SERVERS) });
}
