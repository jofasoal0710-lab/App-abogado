/** Reglas puras de «Presentar documento» en una cita en video (sin acceso a la base de datos). */

export const PRESENT_EXTS = ["pdf", "png", "jpg", "jpeg", "gif", "webp"] as const;
export const MAX_PAGE = 9999;
/**
 * Cuánto puede pasar sin que el navegador de la abogada consulte la sala antes de dejar de presentar. Ella consulta
 * cada segundo o poco más; si se va (cierra la pestaña o la pantalla) y el aviso de salida no llega, esto lo corta.
 */
export const PRESENT_HOST_FRESH_MS = 8_000;

/** Solo PDF e imágenes: se muestran tal cual en el navegador del cliente, sin ejecutar nada. */
export function canPresentName(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot > 0 && (PRESENT_EXTS as readonly string[]).includes(name.slice(dot + 1).toLowerCase());
}

export const presentKind = (name: string): "pdf" | "image" => (name.toLowerCase().endsWith(".pdf") ? "pdf" : "image");

/** Página a mostrar: entero de 1 a 9999; si no, null. */
export function pageNumber(raw: unknown): number | null {
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= MAX_PAGE ? n : null;
}

export type Presenting = { documentId: number; name: string; kind: "pdf" | "image"; page: number; since: string };

/** Dirección desde la que el cliente (o la abogada) ve el documento presentado. `since` evita que el navegador reutilice uno anterior. */
export function presentationSrc(roomId: number, p: Presenting, peer: string | null): string {
  const q = new URLSearchParams({ d: String(p.documentId), s: String(new Date(p.since).getTime()) });
  if (peer) q.set("p", peer);
  const hash = p.kind === "pdf" ? `#page=${p.page}&toolbar=0&navpanes=0` : "";
  return `/api/video/${roomId}/presentacion?${q}${hash}`;
}

/** Un aviso del registro de seguridad sobre lo que se mostró en una cita. */
export type PresentedEvent = { at: Date; kind: string; detail: string | null };

/**
 * Líneas para la nota de cierre de la cita: qué se le mostró al cliente y a qué hora. Sale del registro que ya se
 * lleva al presentar, así que queda constancia en el expediente aunque la cita no se haya grabado.
 */
export function presentedLines(events: PresentedEvent[], time: (d: Date) => string): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.kind === "video_presentacion_iniciada") {
      const m = /«([^»]+)»/.exec(e.detail ?? "");
      out.push(`${time(e.at)} · documento «${m?.[1] ?? "sin nombre"}»`);
    } else if (e.kind === "video_pantalla_iniciada") out.push(`${time(e.at)} · el expediente (pantalla)`);
    else if (e.kind === "video_vista_iniciada") {
      const m = /partes: ([^·]+)/.exec(e.detail ?? "");
      out.push(`${time(e.at)} · vista del expediente${m ? ` (${m[1].trim()})` : ""}`);
    }
  }
  return out;
}
