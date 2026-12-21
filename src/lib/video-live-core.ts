/**
 * «Vista del expediente en vivo»: lo que el cliente ve cuando la abogada presenta el expediente desde un teléfono
 * (donde el navegador no deja capturar la pantalla). No es la pantalla de la abogada: es una copia de solo lectura
 * que arma el servidor, y solo con las partes que la abogada marcó.
 */

export const LIVE_SECTIONS = ["resumen", "plazos", "documentos", "notas"] as const;
export type LiveSection = (typeof LIVE_SECTIONS)[number];

export const LIVE_SECTION_LABELS: Record<LiveSection, { title: string; hint: string }> = {
  resumen: { title: "Datos del caso", hint: "Número, asunto, materia, juzgado y estado." },
  plazos: { title: "Plazos y audiencias", hint: "Lo que viene, con fecha y hora." },
  documentos: { title: "Lista de documentos", hint: "Solo los nombres; no se pueden abrir ni descargar." },
  notas: { title: "Notas que elijas", hint: "Solo las notas que marques abajo." },
};

export const MAX_LIVE_NOTES = 12;

export type LiveSpec = { sections: LiveSection[]; noteIds: number[] };

export const AREA_LABELS: Record<string, string> = {
  civil: "Civil",
  penal: "Penal",
  laboral: "Laboral",
  mercantil: "Mercantil",
  familia: "Familia",
  administrativo: "Administrativo",
  fiscal: "Fiscal",
  inmobiliario: "Inmobiliario",
  otros: "Otros",
};

export const EVENT_KIND_LABELS: Record<string, string> = { audiencia: "Audiencia", plazo: "Plazo", reunion: "Reunión", tarea: "Tarea" };

/**
 * Valida lo que llega del navegador: solo secciones conocidas (sin repetir), solo identificadores enteros de notas,
 * y «notas» únicamente si se marcó al menos una. Devuelve null si no queda nada que mostrar.
 */
export function parseLiveSpec(raw: unknown): LiveSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { sections?: unknown; noteIds?: unknown };
  if (!Array.isArray(r.sections)) return null;
  const sections = LIVE_SECTIONS.filter((s) => (r.sections as unknown[]).includes(s));
  const ids = Array.isArray(r.noteIds) ? r.noteIds : [];
  const noteIds = [...new Set(ids.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0))].slice(0, MAX_LIVE_NOTES);
  const final = sections.filter((s) => s !== "notas" || noteIds.length > 0);
  if (final.length === 0) return null;
  return { sections: final, noteIds: final.includes("notas") ? noteIds : [] };
}

export type LiveContent = {
  matterNumber: string;
  resumen?: { number: string; title: string; area: string; court: string | null; caseNumber: string | null; status: string; lawyer: string | null };
  plazos?: { title: string; kind: string; startsAt: string; location: string | null }[];
  documentos?: { name: string; category: string; date: string }[];
  notas?: { id: number; date: string; body: string }[];
};

/** Texto corto de una nota para elegirla en la lista (sin partirla a mitad de palabra). */
export function notePreview(body: string, max = 90): string {
  const one = body.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  const cut = one.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut) + "…";
}
