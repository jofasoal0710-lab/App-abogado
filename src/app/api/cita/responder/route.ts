import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { videoRooms } from "@/db/schema";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { roomForToken } from "@/lib/video";
import { guestMayView, VIDEO_COOKIE } from "@/lib/video-core";
import { json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** El cliente responde a la invitación desde su enlace: «confirmo» o «necesito otra hora» (con un mensaje corto opcional). */
export async function POST(req: Request) {
  const token = (await cookies()).get(VIDEO_COOKIE)?.value ?? "";
  const room = await roomForToken(token);
  if (!room || !guestMayView(room, new Date())) return json({ error: "Este enlace ya no es válido." }, 410);
  const { ip } = await requestMeta();
  if (await consumeQuota(`video-reply|${room.id}|${ip}`, 30, 10)) return json({ error: "Demasiados intentos. Espere unos minutos." }, 429);
  const body = await readJson<{ answer?: unknown; note?: unknown }>(req);
  const answer = body?.answer === "confirmo" ? "confirmada" : body?.answer === "otra_hora" ? "otra_hora" : null;
  if (!answer) return json({ error: "Respuesta no válida." }, 400);
  const note = typeof body?.note === "string" ? body.note.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) : "";
  await db
    .update(videoRooms)
    .set({ guestConfirmation: answer, guestConfirmedAt: new Date(), guestNote: answer === "otra_hora" && note ? note : null })
    .where(eq(videoRooms.id, room.id));
  await logSecurityEvent("video_cliente_respondio", { ip, detail: `Cita #${room.id} · expediente #${room.matterId} · ${answer}` });
  return json({ ok: true, confirmation: answer });
}
