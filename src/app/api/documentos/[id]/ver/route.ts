import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { serveInlineDocument } from "@/lib/doc-inline";

export const dynamic = "force-dynamic";

/** PDF o imagen para verlos dentro de la propia página del documento. (La lectura se registra al abrir la página del visor.) */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("No encontrado", { status: 404 });
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), matterAccessSql(user, documents.matterId))).limit(1);
  if (!doc) return new Response("No encontrado", { status: 404 });
  return serveInlineDocument(doc);
}
