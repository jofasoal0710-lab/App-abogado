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
import { roomDeletable, roomLinkStatus, roomNeverHappened } from "@/lib/video-core";
import { cancelRoomAction, deleteRoomAction, deleteUnusedRoomsAction } from "./actions";
import { NewRoomForm, ReminderButtons, RenewLink, RescheduleForm } from "./invite";
import { confirmationLabel, untilText } from "@/lib/video-sched";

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
  const savedCount = (id: number) => recs.filter((x) => x.roomId === id && x.documentId).length;
  const unused = rooms.filter((r) => roomNeverHappened(r, savedCount(r.id)) && roomDeletable(r, 0, now)).length;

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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="h-citas" className="font-serif text-lg font-semibold">Citas de este expediente</h2>
          {unused > 0 && (
            <form action={deleteUnusedRoomsAction.bind(null, matterId)}>
              <ConfirmButton message={`¿Quitar ${unused} ${unused === 1 ? "cita que no se hizo" : "citas que no se hicieron"}? Son las que no llegaron a conectarse con el cliente y no tienen grabación. Las citas programadas también se quitan de la agenda.`} className="btn-ghost btn-sm" testId="quitar-no-hechas">
                Quitar las {unused} que no se hicieron
              </ConfirmButton>
            </form>
          )}
        </div>
        {rooms.length === 0 ? (
          <p className="text-sm text-ink-500">Todavía no hay citas en video. Crea la primera arriba.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="table" data-testid="lista-citas">
              <thead>
                <tr>
                  <th>Cita</th>
                  <th className="whitespace-nowrap">Estado</th>
                  <th className="whitespace-nowrap">Cliente</th>
                  <th className="whitespace-nowrap">Grabaciones</th>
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
                        <div className="text-xs text-ink-500">{r.scheduledAt ? `Programada ${formatDateTime(r.scheduledAt)} · ${r.durationMinutes} min${r.status === "abierta" ? ` · ${untilText(r.scheduledAt, now)}` : ""}` : `Creada ${formatDateTime(r.createdAt)}`}</div>
                        {r.status === "abierta" && (
                          // En el teléfono la tabla se desplaza hacia el lado y los botones quedan lejos: «Entrar» va aquí, a la vista.
                          <a href={`/video/${r.id}`} className="btn-primary btn-sm mt-2 inline-flex sm:hidden" data-testid={`entrar-movil-${r.id}`}>
                            Entrar a la sala
                          </a>
                        )}
                        {r.scheduledAt && r.status === "abierta" && (
                          <div className="mt-1" data-testid={`confirmacion-${r.id}`}>
                            {r.guestConfirmation === "confirmada" ? <span className="badge-green">{confirmationLabel(r.guestConfirmation)}</span> : r.guestConfirmation === "otra_hora" ? <span className="badge-amber">{confirmationLabel(r.guestConfirmation)}</span> : <span className="badge-gray">{confirmationLabel(r.guestConfirmation)}</span>}
                            {r.guestConfirmation === "otra_hora" && r.guestNote && <span className="ml-2 text-xs text-ink-600">«{r.guestNote}»</span>}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {st === "activo" ? <span className="badge-green">Abierta</span> : st === "aun_no" ? <span className="badge-gray">Programada</span> : st === "finalizada" ? <span className="badge-gray">Terminada</span> : st === "cancelada" ? <span className="badge-gray">Cancelada</span> : <span className="badge-amber">Enlace {st}</span>}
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
                      <td className="text-right [&>div]:ml-auto [&>div]:max-w-[16rem]">
                        {roomDeletable(r, savedCount(r.id), now) && (
                          <form action={deleteRoomAction.bind(null, r.id)} className="inline-block">
                            <ConfirmButton message={`¿Eliminar «${r.title}» de la lista? ${r.scheduledAt ? "Si estaba programada, también se quita de la agenda. " : ""}No se puede deshacer.`} className="btn-ghost btn-sm text-red-700" testId={`eliminar-cita-${r.id}`}>
                              Eliminar
                            </ConfirmButton>
                          </form>
                        )}
                        {r.status === "finalizada" && r.summarySentAt && (
                          <div className="mb-1 text-xs text-emerald-800" data-testid={`resumen-enviado-${r.id}`}>
                            Resumen enviado por correo el {formatDateTime(r.summarySentAt)}
                          </div>
                        )}
                        {r.status === "finalizada" && r.startedAt && (
                          <a href={`/api/resumen-cita/${r.id}`} className="btn-secondary btn-sm mr-1 inline-block" data-testid={`resumen-pdf-${r.id}`}>
                            Resumen PDF
                          </a>
                        )}
                        {r.status === "abierta" && (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {/* <a> y no <Link>: la política de permisos (cámara) es del documento, y solo una carga completa recibe la de la sala. */}
                            <a href={`/video/${r.id}`} className="btn-primary btn-sm">Entrar</a>
                            <RenewLink roomId={r.id} />
                            {r.scheduledAt && !r.startedAt && <RescheduleForm roomId={r.id} minutes={r.durationMinutes} />}
                            {r.scheduledAt && !r.startedAt && <ReminderButtons roomId={r.id} dayDone={!!r.reminderDayAt} hourDone={!!r.reminderHourAt} />}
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
