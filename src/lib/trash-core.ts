/** Días que algo borrado se puede recuperar desde la papelera. */
export const TRASH_DAYS = 30;
/** Los archivos de los documentos borrados se conservan un poco más, para no perderlos si el aviso de limpieza se retrasa. */
export const TRASH_FILE_KEEP_DAYS = TRASH_DAYS + 7;

/**
 * Qué se puede recuperar. La app ya guarda la fila completa de cada borrado (tabla data_audit, SEC-004);
 * la papelera se apoya en eso: no hay una segunda copia de los datos.
 */
export const TRASH_TABLES = {
  events: { kind: "Plazo o evento", labelKey: "title" },
  matter_notes: { kind: "Nota", labelKey: "body" },
  documents: { kind: "Documento", labelKey: "name" },
  writings: { kind: "Escrito", labelKey: "title" },
  clients: { kind: "Cliente", labelKey: "name" },
  time_entries: { kind: "Horas", labelKey: "description" },
  matters: { kind: "Expediente", labelKey: "title" },
} as const;

/**
 * Lo que se borra junto con un expediente y que el registro de cambios guarda; al recuperar el expediente vuelve también.
 * NO vuelven las citas en video, los pedidos de documentos, las menciones ni el cronómetro: no se guardan en ese registro.
 */
export const MATTER_CHILD_TABLES = [
  "matter_members",
  "matter_notes",
  "events",
  "documents",
  "writings",
  "time_entries",
  "matter_citations",
  "matter_expenses",
  "matter_funds",
  "matter_fee_stages",
  "registry_checks",
  "demand_analyses",
  "intake_requests",
] as const;
export type TrashTable = keyof typeof TRASH_TABLES;
export const isTrashTable = (t: string): t is TrashTable => Object.prototype.hasOwnProperty.call(TRASH_TABLES, t);

/** Texto corto para mostrar de la fila borrada. */
export function trashLabel(table: TrashTable, data: Record<string, unknown>): string {
  const v = data[TRASH_TABLES[table].labelKey];
  const text = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (!text) return TRASH_TABLES[table].kind;
  return text.length > 80 ? text.slice(0, 79).trimEnd() + "…" : text;
}

/** Columnas de la fila guardada que se pueden volver a insertar (solo nombres de columna simples). */
export function restorableColumns(data: Record<string, unknown>): string[] {
  return Object.keys(data).filter((k) => /^[a-z][a-z0-9_]*$/.test(k));
}
