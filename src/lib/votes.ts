/**
 * Votos y sentencias citados en los escritos y notas de un expediente. No se comprueba que existan (la app no tiene el
 * texto de la jurisprudencia): se detectan, se ordenan y se avisa de lo que se ve mal escrito, para revisarlo en el
 * buscador oficial (Nexus PJ) antes de presentar.
 */
export type VoteCitation = {
  /** Como aparece en el texto. */
  raw: string;
  /** «1234-2020» (número-año) o «2020-001234» (año-número, formato de la Sala Constitucional). */
  id: string | null;
  court: string | null;
  /** Qué se ve mal, si algo. */
  problem: string | null;
};

const COURTS: [RegExp, string][] = [
  [/sala\s+constitucional/i, "Sala Constitucional"],
  [/sala\s+primera/i, "Sala Primera"],
  [/sala\s+segunda/i, "Sala Segunda"],
  [/sala\s+tercera/i, "Sala Tercera"],
  [/tribunal\s+de\s+casaci[oó]n/i, "Tribunal de Casación"],
  [/tribunal\s+contencioso/i, "Tribunal Contencioso Administrativo"],
];

const NUM = String.raw`(?:n(?:\.?\s?[º°o]\.?|[uú]m(?:ero|\.)?)?\s*)?`;
const WORD = String.raw`(?:voto|sentencia|resoluci[oó]n)`;
const WITH_ID = new RegExp(String.raw`\b${WORD}\s+${NUM}(\d{1,7})\s*[-–]\s*(\d{1,7})\b`, "gi");
const NO_ID = /\b(voto|sentencia)\s+(?:de\s+la\s+|del\s+)?(?:sala\s+(?:constitucional|primera|segunda|tercera)|tribunal\s+[a-záéíóú ]{3,30})(?![^.\n]{0,40}\d{3,})/gi;

export function findVotes(text: string, today = new Date()): VoteCitation[] {
  const year = today.getFullYear();
  const out: VoteCitation[] = [];
  const seen = new Set<string>();
  // El tribunal suele ir justo después del número («voto 1234-2020 de la Sala Segunda») o, si no, justo antes.
  const courtNear = (i: number, len: number) => {
    const after = text.slice(i + len, i + len + 45);
    const before = text.slice(Math.max(0, i - 45), i);
    const pick = (s: string, last: boolean) => {
      const hits = COURTS.map(([rx, name]) => ({ name, at: s.search(rx) })).filter((h) => h.at >= 0).sort((x, y) => (last ? y.at - x.at : x.at - y.at));
      return hits[0]?.name ?? null;
    };
    return pick(after, false) ?? pick(before, true);
  };
  for (const m of text.matchAll(WITH_ID)) {
    const [a, b] = [m[1], m[2]];
    const yearFirst = a.length === 4 && Number(a) >= 1980 && Number(a) <= year + 1 && b.length >= 3;
    const y = Number(yearFirst ? a : b);
    const n = Number(yearFirst ? b : a);
    const id = yearFirst ? `${a}-${b.padStart(6, "0")}` : `${n}-${y}`;
    let problem: string | null = null;
    if (!n) problem = "El número del voto es cero.";
    else if (!(y >= 1980 && y <= year + 1)) problem = `El año ${y} no es plausible para un voto.`;
    else if (!yearFirst && b.length !== 4) problem = "El año debe llevar cuatro dígitos (por ejemplo, 1234-2020).";
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ raw: m[0].trim(), id, court: courtNear(m.index ?? 0, m[0].length), problem });
  }
  for (const m of text.matchAll(NO_ID)) {
    const key = `sin:${m[0].toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ raw: m[0].trim(), id: null, court: courtNear(m.index ?? 0, m[0].length), problem: "Cita un voto sin su número: indícalo (por ejemplo, voto 1234-2020) o quita la cita." });
  }
  return out.slice(0, 60);
}
