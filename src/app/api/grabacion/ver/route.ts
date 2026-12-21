import { currentShare } from "@/lib/video-share";
import { serveRecording } from "@/lib/video-stream";

export const dynamic = "force-dynamic";

/** La grabación para el cliente que tiene un enlace válido (y la contraseña, si la lleva). Solo sirve ese documento. */
export async function GET(req: Request) {
  const s = await currentShare();
  if (!s) return new Response("No autorizado", { status: 401, headers: { "Cache-Control": "no-store" } });
  return serveRecording(req, s.doc);
}
