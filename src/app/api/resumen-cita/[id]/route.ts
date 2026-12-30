import { getAccessibleMatter } from "@/lib/access";
import { WRITE_DENIED, getWritableMatter } from "@/lib/matter-write";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { loadRoomReport, roomOf, roomReportPdf } from "@/lib/video-report";
import { roomReportFilename } from "@/lib/video-report-core";

export const dynamic = "force-dynamic";

async function pdf(id: string, summary: string | null) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  if (!can(user, "videocitas.usar")) return new Response("No tienes permiso.", { status: 403 });
  const n = Number(id);
  const room = Number.isInteger(n) ? await roomOf(n) : null;
  const matter = room ? await getAccessibleMatter(user, room.matterId) : null;
  if (matter && !(await getWritableMatter(user, matter.id))) return new Response(WRITE_DENIED, { status: 403 });
  if (!room || !matter) return new Response("No encontrado", { status: 404 });
  const data = await loadRoomReport(room, user.name, summary);
  if (!data) return new Response("La cita todavía no terminó.", { status: 409 });
  const bytes = await roomReportPdf(data);
  const { ip } = await requestMeta();
  await logSecurityEvent("video_resumen_descargado", { actorId: user.id, ip, detail: `Cita #${room.id} · expediente ${matter.number}` });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${roomReportFilename(matter.number, data.startedAt)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** PDF del resumen de una cita terminada, con el resumen armado con las notas. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return pdf((await ctx.params).id, null);
}

/** Igual, pero con el texto del resumen ya editado por la abogada (formulario de la pantalla de cierre). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const form = await req.formData().catch(() => null);
  const summary = form ? String(form.get("summary") ?? "").slice(0, 6000) : null;
  return pdf((await ctx.params).id, summary);
}
