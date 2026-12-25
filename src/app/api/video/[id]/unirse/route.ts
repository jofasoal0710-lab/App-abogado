import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { hostIsFresh, joinAsGuest, roomView } from "@/lib/video";
import { pushGuestWaiting } from "@/lib/push";
import { cleanGuestName, guestMayEnter } from "@/lib/video-core";
import { guard, json, readJson } from "@/lib/video-http";

export const dynamic = "force-dynamic";

/** El cliente entra a la sala con su enlace: escribe su nombre y ocupa su lugar (solo una persona a la vez). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard((await ctx.params).id, req, { host: false, guestNeedsPeer: false });
  if ("res" in g) return g.res;
  const { room } = g.actor;
  if (!guestMayEnter(room, new Date())) return json({ error: "Este enlace ya no es válido. Pide uno nuevo al despacho.", expired: true }, 410);
  const { ip } = await requestMeta();
  if (await consumeQuota(`video-join|${ip}`, 60, 10)) return json({ error: "Demasiados intentos. Espera unos minutos." }, 429);
  const body = await readJson<{ name?: unknown; peer?: unknown }>(req);
  const name = cleanGuestName(body?.name);
  if (!name) return json({ error: "Escribe tu nombre (al menos 2 letras)." }, 400);
  const peer = typeof body?.peer === "string" && /^[0-9a-f]{32}$/.test(body.peer) ? body.peer : null;
  const joined = await joinAsGuest(room, name, peer);
  if (!joined.ok) return json({ error: "Esta cita ya tiene a otra persona conectada con este enlace. Si eres tú, espera unos segundos y vuelve a intentarlo.", busy: true }, 409);
  if (joined.peer !== peer) {
    await logSecurityEvent("video_cliente_entro", { ip, detail: `Cita #${room.id} · expediente #${room.matterId} · ${name}` });
    // Si la abogada aún no está en la sala, le llega un aviso al teléfono.
    if (!hostIsFresh(room)) void pushGuestWaiting(room, name);
  }
  const view = await roomView({ side: "guest", room: { ...room, guestPeerId: joined.peer } });
  return json({ peer: joined.peer, state: view });
}
