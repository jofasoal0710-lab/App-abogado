/** Distribución del video de la grabación de una cita: reglas puras (el dibujo está en el navegador de la abogada). */

export const REC_W = 1280;
export const REC_H = 720;

export type Rect = { x: number; y: number; w: number; h: number };

/** Mayor rectángulo con la forma de la imagen (sw×sh) que cabe dentro de `box`, centrado. Sin recortar nada. */
export function fitRect(sw: number, sh: number, box: Rect): Rect {
  if (!(sw > 0) || !(sh > 0)) return { ...box };
  const k = Math.min(box.w / sw, box.h / sh);
  const w = sw * k;
  const h = sh * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/**
 * Sin nada presentado: el cliente y la abogada lado a lado. Con algo presentado (un documento, el expediente o la vista
 * en vivo): lo presentado ocupa casi todo el cuadro y las dos cámaras quedan en una columna a la derecha, para que
 * en la grabación se vea qué se mostró y que las dos personas estaban en la cita.
 */
export function recordingLayout(presenting: boolean): { present: Rect | null; client: Rect; lawyer: Rect } {
  if (!presenting) {
    return { present: null, client: { x: 0, y: 0, w: REC_W / 2, h: REC_H }, lawyer: { x: REC_W / 2, y: 0, w: REC_W / 2, h: REC_H } };
  }
  const col = 320;
  return {
    present: { x: 0, y: 0, w: REC_W - col, h: REC_H },
    client: { x: REC_W - col, y: 0, w: col, h: REC_H / 2 },
    lawyer: { x: REC_W - col, y: REC_H / 2, w: col, h: REC_H / 2 },
  };
}

/** Texto de la franja que se dibuja sobre lo presentado: qué se muestra (y la página, si es un PDF). */
export function presentationCaption(p: { kind: "expediente" | "documento" | "vista"; name?: string; page?: number; isPdf?: boolean }): string {
  if (p.kind === "expediente") return "Presentando el expediente";
  if (p.kind === "vista") return "Mostrando una vista del expediente";
  const name = (p.name ?? "documento").trim() || "documento";
  const short = name.length > 60 ? `${name.slice(0, 57)}…` : name;
  return p.isPdf && p.page ? `${short} · pág. ${p.page}` : short;
}
