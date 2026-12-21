import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { serveRecording } from "@/lib/video-stream";

export const dynamic = "force-dynamic";

/**
 * Reproduce una grabación de cita en video dentro de la propia página del documento, con saltos (Range). Solo para
 * documentos de video del expediente al que se tiene acceso; el tipo sale de la base de datos, nunca del cliente.
 * (La lectura se registra al abrir la página del visor, no en cada tramo que pide el navegador.)
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("No encontrado", { status: 404 });
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), matterAccessSql(user, documents.matterId))).limit(1);
  if (!doc) return new Response("No encontrado", { status: 404 });
  return serveRecording(req, doc);
}
