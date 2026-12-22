import "server-only";
import { customMessage } from "./message-templates";
import { LINK_OPENS_BEFORE_MIN, formatWhen, hello, type InviteInput } from "./video-sched";

/** El mensaje de la cita con el texto propio del despacho, o null si no tiene uno para ese tipo. */
export async function customVideoMessage(kind: "invitacion" | "dia" | "hora", o: InviteInput): Promise<string | null> {
  const saludo = hello(o.guest);
  if (kind === "invitacion") {
    const cuando = o.startsAt ? `Quedamos para el ${formatWhen(o.startsAt)}${o.minutes ? ` (unos ${o.minutes} minutos)` : ""}.` : "Le comparto el enlace para nuestra cita en video.";
    const apertura = o.startsAt ? `El enlace se abre ${LINK_OPENS_BEFORE_MIN} minutos antes. Al abrirlo podrá confirmar su asistencia y añadir la cita a su calendario.` : "";
    return customMessage("cita_invitacion", { saludo, abogada: o.lawyer, despacho: o.firm, cuando, enlace: o.link, apertura });
  }
  const hora = o.startsAt ? o.startsAt.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ") : "";
  if (kind === "dia") return customMessage("cita_recordatorio_dia", { saludo, cuando: o.startsAt ? formatWhen(o.startsAt) : "", enlace: o.link });
  return customMessage("cita_recordatorio_hora", { saludo, hora, enlace: o.link });
}
