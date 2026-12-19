import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { videoRooms } from "@/db/schema";
import { guestSlotFree, nextConsent, type ConsentAction } from "@/lib/video-core";
import { logConsent, stopActiveRecording } from "@/lib/video";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

const ACTIONS: readonly ConsentAction[] = ["solicitar", "aceptar", "rechazar", "revocar", "detener"];

/**
 * El permiso para grabar. Solo el abogado puede pedirlo y solo el cliente puede darlo, negarlo o retirarlo; cada
 * cambio queda anotado con el texto que se le mostró. Detenerse (por cualquiera) agota el permiso.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req);
  if ("res" in g) return g.res;
  const { actor } = g;
  const { room } = actor;
  const body = await readJson<{ accion?: unknown }>(req);
  const accion = body?.accion as ConsentAction;
  if (!ACTIONS.includes(accion)) return json({ error: "Acción no válida." }, 400);

  const next = nextConsent(room.consentState, accion, actor.side);
  if (!next) return json({ error: "Esa acción no es posible ahora.", consent: room.consentState }, 409);

  if (accion === "solicitar") {
    if (guestSlotFree(room.guestSeenAt, new Date())) return json({ error: "El cliente aún no está en la sala." }, 409);
    await db.update(videoRooms).set({ consentState: "solicitado" }).where(eq(videoRooms.id, room.id));
    await logConsent(room, "solicitada", "host");
    return json({ consent: "solicitado" });
  }

  if (accion === "aceptar" || accion === "rechazar") {
    // Condicional: solo si la solicitud sigue abierta (si el abogado ya la cambió, no se pisa).
    const rows = await db
      .update(videoRooms)
      .set({ consentState: next })
      .where(and(eq(videoRooms.id, room.id), eq(videoRooms.consentState, "solicitado")))
      .returning({ id: videoRooms.id });
    if (!rows[0]) return json({ error: "La solicitud ya no está vigente.", consent: room.consentState }, 409);
    await logConsent(room, accion === "aceptar" ? "aceptada" : "rechazada", "guest");
    return json({ consent: next });
  }

  if (accion === "revocar") {
    await stopActiveRecording(room.id, { event: "revocada", side: "guest", consent: "revocado", userId: null });
    return json({ consent: "revocado" });
  }

  // detener (abogado)
  const r = await stopActiveRecording(room.id, { event: "detenida", side: "host", consent: "ninguno", userId: actor.side === "host" ? actor.user.id : null });
  return json({ consent: "ninguno", documentId: r?.documentId ?? null });
}
