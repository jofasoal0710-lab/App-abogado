/** Etiquetas del despacho: reglas puras (nombre, colores, topes). Sin acceso a la base de datos. */

export const TAG_COLORS = {
  gris: { label: "Gris", chip: "bg-ink-100 text-ink-800 ring-ink-200" },
  azul: { label: "Azul", chip: "bg-brand-50 text-brand-800 ring-brand-200" },
  verde: { label: "Verde", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  amarillo: { label: "Amarillo", chip: "bg-amber-50 text-amber-800 ring-amber-200" },
  rojo: { label: "Rojo", chip: "bg-red-50 text-red-700 ring-red-200" },
  violeta: { label: "Violeta", chip: "bg-violet-50 text-violet-700 ring-violet-200" },
} as const;
export type TagColor = keyof typeof TAG_COLORS;
export const isTagColor = (v: unknown): v is TagColor => typeof v === "string" && Object.prototype.hasOwnProperty.call(TAG_COLORS, v);
export const tagChipClass = (color: string) => (isTagColor(color) ? TAG_COLORS[color].chip : TAG_COLORS.gris.chip);

export const MAX_TAG_NAME = 30;
export const MAX_TAGS_PER_ITEM = 10;
export const MAX_TAGS_TOTAL = 100;

/** Nombre limpio: sin espacios sobrantes ni caracteres de control; vacío si no sirve. */
export function cleanTagName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  return s;
}

/** Color que se propone al crear una etiqueta nueva: reparte los colores según el número de etiquetas. */
export function nextColor(existing: number): TagColor {
  const keys = Object.keys(TAG_COLORS) as TagColor[];
  return keys[(existing + 1) % keys.length];
}
