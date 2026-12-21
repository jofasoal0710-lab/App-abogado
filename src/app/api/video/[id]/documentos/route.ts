import { listPresentable } from "@/lib/video-present";
import { guard, json } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** Los documentos del expediente de la cita que la abogada puede presentar. El cliente no tiene acceso a esta lista. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { guest: false });
  if ("res" in g) return g.res;
  return json({ documents: await listPresentable(g.actor.room.matterId) });
}
