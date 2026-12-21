import { desc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ConfirmButton } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { videoRecordings, videoRooms } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { closeStaleRecordings } from "@/lib/video";
import { roomLinkStatus } from "@/lib/video-core";
import { cancelRoomAction } from "./actions";
import { NewRoomForm, RenewLink } from "./invite";

export const metadata: Metadata = { title: "Citas en video" };
export const dynamic = "force-dynamic";

export default async function VideoCitasPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const matterId = Number(id);
  if (!Number.isInteger(matterId) || matterId <= 0) notFound();
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) notFound();
  if (!can(user, "videocitas.usar")) redirect("/?error=forbidden");

  await closeStaleRecordings();
  const rooms = await db.select().from(videoRooms).where(eq(videoRooms.matterId, matterId)).orderBy(desc(videoRooms.createdAt)).limit(30);
  const recs = rooms.length ? await db.select().from(videoRecordings).where(inArray(videoRecordings.roomId, rooms.map((r) => r.id))) : [];
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Citas en video"
        subtitle={<>{matter.number} · {matter.title}</>}
        actions={<Link href={`/expedientes/${matterId}`} className="btn-secondary">← Volver al expediente</Link>}
      />
      <div className="mb-6">
        <NewRoomForm matterId={matterId} />
      </div>

      <section className="card card-pad" aria-labelledby="h-citas">
        <h2 id="h-citas" className="mb-3 font-serif text-lg font-semibold">Citas de este expediente</h2>
        {rooms.length === 0 ? (
          <p className="text-sm text-ink-500">Todavía no hay citas en video. Crea la primera arriba.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="table" data-testid="lista-citas">
              <thead>
                <tr>
                  <th>Cita</th>
                  <th>Estado</th>
                  <th>Cliente</th>
                  <th>Grabaciones</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rooms.map((r) => {
                  const st = roomLinkStatus(r, now);
                  const mine = recs.filter((x) => x.roomId === r.id && x.documentId);
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="font-medium">{r.title}</div>
                        <div className="text-xs text-ink-500">{r.scheduledAt ? `Programada ${formatDateTime(r.scheduledAt)}` : `Creada ${formatDateTime(r.createdAt)}`}</div>
                      </td>
                      <td>
                        {st === "activo" ? <span className="badge-green">Abierta</span> : st === "finalizada" ? <span className="badge-gray">Terminada</span> : st === "cancelada" ? <span className="badge-gray">Cancelada</span> : <span className="badge-amber">Enlace {st}</span>}
                      </td>
                      <td>{r.guestName ?? <span className="text-ink-500">—</span>}</td>
                      <td>
                        {mine.length === 0 ? (
                          <span className="text-ink-500">Sin grabar</span>
                        ) : (
                          <ul className="space-y-1">
                            {mine.map((m) => (
                              <li key={m.id}>
                                <Link className="link tap" href={`/documentos/${m.documentId}`}>
                                  Ver grabación{m.part > 1 ? ` (parte ${m.part})` : ""}
                                </Link>
                                {m.status === "incompleta" && <span className="badge-amber ml-1">Incompleta</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="text-right">
                        {r.status === "abierta" && (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {/* <a> y no <Link>: la política de permisos (cámara) es del documento, y solo una carga completa recibe la de la sala. */}
                            <a href={`/video/${r.id}`} className="btn-primary btn-sm">Entrar</a>
                            <RenewLink roomId={r.id} />
                            <form action={cancelRoomAction.bind(null, r.id)}>
                              <ConfirmButton message="¿Cancelar esta cita? El enlace dejará de funcionar." className="btn-ghost btn-sm text-red-700">
                                Cancelar
                              </ConfirmButton>
                            </form>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
