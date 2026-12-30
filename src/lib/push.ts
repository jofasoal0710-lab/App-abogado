import "server-only";
import * as webpush from "web-push";
import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, noteMentions, pushSent, pushSubscriptions, users } from "@/db/schema";
import { config } from "./config";
import { dueEventPushes, parseQuietHours, pushPayload, type PushDue } from "./push-core";

/** Las claves VAPID identifican al servidor ante el servicio de empuje. Sin ellas, los avisos están apagados. */
export const pushEnabled = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? "";

function setup() {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || `mailto:${process.env.MAIL_FROM || "avisos@example.com"}`, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
}

export type PushResult = { status: "ok" | "off"; sent: number; failed: number; removed: number };

async function deliver(userId: number, due: PushDue): Promise<{ sent: number; failed: number; removed: number }> {
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  const body = JSON.stringify(pushPayload(due));
  let sent = 0, failed = 0, removed = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: "normal" });
      sent++;
      await db.update(pushSubscriptions).set({ lastOkAt: new Date() }).where(eq(pushSubscriptions.id, s.id));
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        // El aparato ya no recibe avisos (se desinstaló la app o se retiró el permiso): se olvida.
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        removed++;
      } else failed++;
    }
  }
  return { sent, failed, removed };
}

/** Marca el aviso como enviado; false si ya estaba (así nadie recibe el mismo aviso dos veces, aunque corran dos procesos). */
async function claim(userId: number, kind: string, refId: number): Promise<boolean> {
  const r = await db.insert(pushSent).values({ userId, kind, refId }).onConflictDoNothing().returning({ k: pushSent.kind });
  return r.length > 0;
}

/** Si no llegó a ningún aparato por un fallo pasajero, se suelta la marca para reintentar en la próxima vuelta. */
async function unclaim(userId: number, kind: string, refId: number) {
  await db.delete(pushSent).where(and(eq(pushSent.userId, userId), eq(pushSent.kind, kind), eq(pushSent.refId, refId)));
}

/** Revisa quién tiene algo que avisar y se lo manda. Idempotente: se puede ejecutar cada pocos minutos. */
export async function runPush(opts: { now?: Date } = {}): Promise<PushResult> {
  if (!pushEnabled()) return { status: "off", sent: 0, failed: 0, removed: 0 };
  setup();
  const now = opts.now ?? new Date();
  const total = { sent: 0, failed: 0, removed: 0 };
  const add = (r: { sent: number; failed: number; removed: number }) => { total.sent += r.sent; total.failed += r.failed; total.removed += r.removed; };

  const subscribed = await db.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions).innerJoin(users, eq(users.id, pushSubscriptions.userId)).where(eq(users.active, true));
  const horizon = new Date(now.getTime() + 61 * 60_000);
  for (const { userId } of subscribed) {
    const rows = await db
      .select({ id: events.id, kind: events.kind, title: events.title, startsAt: events.startsAt, completed: events.completed })
      .from(events)
      .where(and(eq(events.assignedId, userId), eq(events.completed, false), lt(events.startsAt, horizon), gte(events.startsAt, new Date(now.getTime() - 14 * 86_400_000))));
    for (const d of dueEventPushes(rows, now, parseQuietHours(process.env.PUSH_QUIET_HOURS))) {
      if (!(await claim(userId, d.kind, d.refId))) continue;
      const r = await deliver(userId, d);
      if (r.sent === 0 && r.failed > 0) await unclaim(userId, d.kind, d.refId);
      add(r);
    }
    // Menciones nuevas en notas (sin leer, de las últimas 24 horas).
    const mentions = await db.select({ id: noteMentions.id, matterId: noteMentions.matterId }).from(noteMentions).where(and(eq(noteMentions.userId, userId), isNull(noteMentions.readAt), gte(noteMentions.createdAt, new Date(now.getTime() - 86_400_000))));
    for (const m of mentions) {
      if (!(await claim(userId, "mencion", m.id))) continue;
      const r = await deliver(userId, { kind: "mencion", refId: m.id, title: "Te mencionaron en una nota", body: "Abre el expediente para leerla.", url: `/expedientes/${m.matterId}?tab=notas` });
      if (r.sent === 0 && r.failed > 0) await unclaim(userId, "mencion", m.id);
      add(r);
    }
  }
  // Limpieza: los registros de avisos viejos ya no sirven.
  await db.delete(pushSent).where(lt(pushSent.sentAt, new Date(now.getTime() - 30 * 86_400_000)));
  return { status: "ok", ...total };
}

/** Aviso de prueba para quien acaba de activarlos. */
export async function sendTestPush(userId: number): Promise<{ sent: number; failed: number; removed: number }> {
  if (!pushEnabled()) return { sent: 0, failed: 0, removed: 0 };
  setup();
  return deliver(userId, { kind: "plazo", refId: -Date.now() % 1_000_000, title: "Avisos activados", body: `Así te avisará ${config.firmName} de plazos y citas.`, url: "/semana" });
}

/** Alguien pidió acceso para editar un expediente: se avisa a quien lo lleva (una sola vez por pedido). Nunca falla el pedido. */
export async function pushAccessRequest(ownerId: number, requestId: number, requester: string, matterNumber: string): Promise<void> {
  try {
    if (!pushEnabled()) return;
    if (!(await claim(ownerId, "acceso", requestId))) return;
    setup();
    const r = await deliver(ownerId, { kind: "acceso", refId: requestId, title: "Pidieron acceso a tu expediente", body: `${requester.slice(0, 60)} pide permiso para editar ${matterNumber}.`, url: "/expedientes/solicitudes" });
    if (!r.sent) await unclaim(ownerId, "acceso", requestId);
  } catch (err) {
    console.error("[push] no se pudo avisar del pedido de acceso:", err);
  }
}

/**
 * El cliente entró a su cita en video y la abogada no está en la sala: se le avisa al teléfono (una sola vez por cita)
 * para que no tenga que estar mirando la pantalla. Nunca falla la entrada del cliente: cualquier error se ignora.
 */
export async function pushGuestWaiting(room: { id: number; createdById: number | null; title: string }, guestName: string): Promise<void> {
  try {
    if (!pushEnabled() || !room.createdById) return;
    if (!(await claim(room.createdById, "cita", room.id))) return;
    setup();
    const r = await deliver(room.createdById, { kind: "cita", refId: room.id, title: "Su cliente ya está en la cita", body: `${guestName.slice(0, 60)} espera en «${room.title.slice(0, 60)}».`, url: `/video/${room.id}` });
    if (!r.sent) await unclaim(room.createdById, "cita", room.id);
  } catch (err) {
    console.error("[push] no se pudo avisar de la sala de espera:", err);
  }
}
