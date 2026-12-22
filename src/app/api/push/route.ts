import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { consumeQuota } from "@/lib/rate-limit";
import { isBase64Url, isValidEndpoint } from "@/lib/push-core";
import { pushEnabled, sendTestPush, vapidPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";
const MAX_DEVICES = 10;

/** ¿Están disponibles los avisos y cuántos aparatos tiene esta persona? */
export async function GET() {
  const user = await requireUser();
  const rows = await db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
  return Response.json({ enabled: pushEnabled(), key: pushEnabled() ? vapidPublicKey() : null, endpoints: rows.map((r) => r.endpoint) }, { headers: { "Cache-Control": "no-store" } });
}

/** Activa los avisos en este aparato. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (!pushEnabled()) return Response.json({ error: "Los avisos al teléfono no están configurados en este despliegue." }, { status: 503 });
  if (await consumeQuota(`push|${user.id}`, 20, 15)) return Response.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  const b = (await req.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; test?: unknown } | null;
  if (!b || !isValidEndpoint(b.endpoint) || !isBase64Url(b.keys?.p256dh, 200) || !isBase64Url(b.keys?.auth, 100)) return Response.json({ error: "Suscripción no válida." }, { status: 400 });
  const mine = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
  if (mine.length >= MAX_DEVICES) return Response.json({ error: `Ya tienes ${MAX_DEVICES} aparatos con avisos. Quita alguno primero.` }, { status: 409 });
  await db
    .insert(pushSubscriptions)
    .values({ userId: user.id, endpoint: b.endpoint, p256dh: b.keys!.p256dh as string, auth: b.keys!.auth as string, userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200) })
    // Si el mismo aparato cambia de persona, el aviso pasa a quien inició sesión ahora.
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: user.id, p256dh: b.keys!.p256dh as string, auth: b.keys!.auth as string } });
  const test = b.test === true ? await sendTestPush(user.id) : null;
  return Response.json({ ok: true, test });
}

/** Quita los avisos de este aparato. */
export async function DELETE(req: Request) {
  const user = await requireUser();
  const b = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (!b || typeof b.endpoint !== "string") return Response.json({ error: "Falta el aparato." }, { status: 400 });
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), eq(pushSubscriptions.endpoint, b.endpoint)));
  return Response.json({ ok: true });
}
