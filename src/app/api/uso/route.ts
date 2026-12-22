import { sql } from "drizzle-orm";
import { db } from "@/db";
import { usageDaily } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { normalizePath } from "@/lib/usage";

export const dynamic = "force-dynamic";

/** Cuenta una visita (o un error) de la pantalla en la que está la persona. Solo la ruta genérica; sin contenido. */
export async function POST(req: Request) {
  const user = await getSessionUser().catch(() => null);
  if (!user) return new Response(null, { status: 204 });
  const body = (await req.json().catch(() => null)) as { path?: unknown; error?: unknown } | null;
  const path = normalizePath(body?.path);
  if (!path) return new Response(null, { status: 204 });
  const isError = body?.error === true;
  await db
    .insert(usageDaily)
    .values({ day: todayISO(), userId: user.id, path, views: isError ? 0 : 1, errors: isError ? 1 : 0 })
    .onConflictDoUpdate({
      target: [usageDaily.day, usageDaily.userId, usageDaily.path],
      set: isError ? { errors: sql`${usageDaily.errors} + 1` } : { views: sql`${usageDaily.views} + 1` },
    })
    .catch(() => null);
  return new Response(null, { status: 204 });
}
