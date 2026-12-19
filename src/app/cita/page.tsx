import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { VideoRoom } from "@/components/video/video-room";
import { db } from "@/db";
import { users } from "@/db/schema";
import { config } from "@/lib/config";
import { roomForToken } from "@/lib/video";
import { guestMayEnter, VIDEO_COOKIE } from "@/lib/video-core";

export const metadata: Metadata = { title: "Cita en video", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** La cita vista por el cliente: sin cuenta, con la cookie de su enlace. */
export default async function CitaPage() {
  const token = (await cookies()).get(VIDEO_COOKIE)?.value ?? "";
  const room = await roomForToken(token);
  if (!room || !guestMayEnter(room, new Date())) redirect("/cita/caducado");
  const [host] = room.createdById ? await db.select({ name: users.name }).from(users).where(eq(users.id, room.createdById)).limit(1) : [];
  const lawyer = host?.name ?? config.firmName;

  return (
    <div className="min-h-screen bg-ink-50">
      <header className="border-b border-ink-200 bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="font-serif text-lg font-semibold">{config.firmName}</p>
            <p className="text-xs text-ink-500">Cita en video</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-4 font-serif text-2xl font-semibold text-ink-900">Su cita con {lawyer}</h1>
        <VideoRoom roomId={room.id} side="guest" title={room.title} firm={config.firmName} lawyerName={lawyer} />
      </main>
    </div>
  );
}
