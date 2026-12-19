import { endRoom } from "@/lib/video";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** El abogado termina la cita: se corta cualquier grabación, se guarda y queda una nota en el expediente. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g || g.actor.side !== "host") return "res" in g ? g.res : json({ error: "No permitido" }, 403);
  await endRoom(g.actor.room, g.actor.user);
  return json({ ok: true });
}
