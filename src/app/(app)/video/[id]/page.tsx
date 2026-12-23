import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { VideoRoom } from "@/components/video/video-room";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { videoRooms } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Cita en video" };
export const dynamic = "force-dynamic";

/** La cita vista por el abogado. */
export default async function VideoRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const roomId = Number(id);
  if (!Number.isInteger(roomId) || roomId <= 0) notFound();
  const [room] = await db.select().from(videoRooms).where(eq(videoRooms.id, roomId)).limit(1);
  if (!room) notFound();
  const matter = await getAccessibleMatter(user, room.matterId);
  if (!matter) notFound();
  if (!can(user, "videocitas.usar")) redirect("/?error=forbidden");
  const back = `/expedientes/${matter.id}/video`;

  return (
    <>
      <PageHeader title={room.title} subtitle={<>{matter.number} · {matter.title}</>} actions={<Link href={back} className="btn-secondary">← Citas del expediente</Link>} />
      {room.status !== "abierta" ? (
        <div className="card card-pad text-sm text-ink-600">
          Esta cita ya terminó. <Link className="link" href={back}>Ver las citas del expediente</Link>.
        </div>
      ) : (
        <VideoRoom roomId={room.id} side="host" title={room.title} firm={config.firmName} lawyerName={user.name} matterLabel={`${matter.number} · ${matter.title}`} endHref={back} matterHref={`/expedientes/${matter.id}`} initialNotes={room.notes ?? ""} />
      )}
    </>
  );
}
