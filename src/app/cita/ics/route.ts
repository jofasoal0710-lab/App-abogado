import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { config } from "@/lib/config";
import { buildIcs } from "@/lib/hearings";
import { getReminderConfig } from "@/lib/reminders/config";
import { roomForToken } from "@/lib/video";
import { guestMayView, VIDEO_COOKIE } from "@/lib/video-core";

export const dynamic = "force-dynamic";

/** La cita como archivo de calendario para el cliente (se identifica con la cookie de su enlace). */
export async function GET() {
  const token = (await cookies()).get(VIDEO_COOKIE)?.value ?? "";
  const room = await roomForToken(token);
  if (!room || !room.scheduledAt || !guestMayView(room, new Date())) return new Response("No existe", { status: 404 });
  const [host] = room.createdById ? await db.select({ name: users.name }).from(users).where(eq(users.id, room.createdById)).limit(1) : [];
  const link = `${getReminderConfig().appUrl.replace(/\/$/, "")}/cita/entrar?t=${token}`;
  const ics = buildIcs(
    [
      {
        uid: `cita-${room.id}@app-abogado`,
        summary: `Cita en video con ${host?.name ?? config.firmName}`,
        startsAt: room.scheduledAt,
        endsAt: new Date(room.scheduledAt.getTime() + room.durationMinutes * 60_000),
        location: link,
        description: `Cita en video. Entre desde este enlace unos minutos antes: ${link}`,
        url: link,
        updatedAt: new Date(),
      },
    ],
    "Cita en video",
  );
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="cita-en-video.ics"', "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" } });
}
