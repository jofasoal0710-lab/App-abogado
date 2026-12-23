/** Comentarios del cliente durante una cita en video: reglas puras (sin base de datos). */

export const MAX_COMMENT_CHARS = 300;
export const MAX_COMMENTS_PER_ROOM = 40;

/** Texto limpio (sin saltos ni espacios de más) de 1 a 300 caracteres, o null si no sirve. */
export function cleanComment(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length >= 1 && t.length <= MAX_COMMENT_CHARS ? t : null;
}

export type CommentRow = { id: number; at: Date | string; docName: string | null; page: number | null; body: string };

/** «Poder.pdf, pág. 2», «Poder.pdf» o «sin documento a la vista». */
export function commentContext(c: Pick<CommentRow, "docName" | "page">): string {
  if (!c.docName) return "sin documento a la vista";
  return c.page && c.page > 1 ? `${c.docName}, pág. ${c.page}` : c.docName;
}

/** Líneas para la nota de cierre: hora, a qué se refería y qué dijo. */
export function commentLines(rows: CommentRow[], time: (d: Date) => string): string[] {
  return rows.map((c) => `${time(new Date(c.at))} · ${commentContext(c)}: «${c.body}»`);
}
