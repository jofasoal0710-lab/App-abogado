import "server-only";
import { actorForRoom, guestMayAct, roomIsOpen, type Actor } from "./video";

export const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...NO_STORE, "Content-Type": "application/json" } });
}

export const PEER_HEADER = "x-peer";

/**
 * Entrada común de las rutas de la cita: identifica quién llama (abogado o cliente) y aplica las reglas de
 * siempre. Los errores son genéricos: quien no tiene nada que ver con la sala recibe «no encontrado».
 *  - needOpen: la sala debe estar abierta (si terminó, 410);
 *  - guestNeedsPeer: el cliente debe ser quien ocupa su lugar (todas las rutas salvo «unirse»).
 */
export async function guard(
  rawId: string,
  req: Request,
  opts: { host?: boolean; guest?: boolean; needOpen?: boolean; guestNeedsPeer?: boolean } = {},
): Promise<{ actor: Actor } | { res: Response }> {
  const { host = true, guest = true, needOpen = true, guestNeedsPeer = true } = opts;
  const actor = await actorForRoom(Number(rawId));
  if (!actor) return { res: json({ error: "No encontrado" }, 404) };
  if ((actor.side === "host" && !host) || (actor.side === "guest" && !guest)) return { res: json({ error: "No permitido" }, 403) };
  if (needOpen && !roomIsOpen(actor.room)) return { res: json({ error: "La cita ya terminó.", ended: true }, 410) };
  if (actor.side === "guest" && guestNeedsPeer && !guestMayAct(actor.room, req.headers.get(PEER_HEADER))) {
    return { res: json({ error: "Tu lugar en la cita ya no está activo. Vuelve a entrar con tu enlace.", rejoin: true }, 403) };
  }
  return { actor };
}

/** Cuerpo JSON de una petición (solo si el tipo es application/json, lo que un formulario de otro sitio no puede enviar). */
export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return null;
  try {
    const v = await req.json();
    return v && typeof v === "object" ? (v as T) : null;
  } catch {
    return null;
  }
}
