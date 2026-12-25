// Un color de acento por materia: se usa en una pastilla o en el borde de una tarjeta, nunca como único dato (siempre va con el nombre).
export type AccentClasses = { dot: string; border: string; soft: string };

const ACCENTS: Record<string, AccentClasses> = {
  laboral: { dot: "bg-amber-500", border: "border-l-amber-500", soft: "bg-amber-50 text-amber-900" },
  familia: { dot: "bg-pink-500", border: "border-l-pink-500", soft: "bg-pink-50 text-pink-900" },
  penal: { dot: "bg-red-600", border: "border-l-red-600", soft: "bg-red-50 text-red-900" },
  civil: { dot: "bg-sky-500", border: "border-l-sky-500", soft: "bg-sky-50 text-sky-900" },
  mercantil: { dot: "bg-emerald-600", border: "border-l-emerald-600", soft: "bg-emerald-50 text-emerald-900" },
  fiscal: { dot: "bg-teal-600", border: "border-l-teal-600", soft: "bg-teal-50 text-teal-900" },
  inmobiliario: { dot: "bg-orange-500", border: "border-l-orange-500", soft: "bg-orange-50 text-orange-900" },
  administrativo: { dot: "bg-violet-500", border: "border-l-violet-500", soft: "bg-violet-50 text-violet-900" },
};
const FALLBACK: AccentClasses = { dot: "bg-ink-400", border: "border-l-ink-400", soft: "bg-ink-100 text-ink-800" };

export const areaAccent = (area: string | null | undefined): AccentClasses => (area && ACCENTS[area]) || FALLBACK;
