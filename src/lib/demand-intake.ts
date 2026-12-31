/**
 * Demandas recibidas desde afuera (PDF o Word sin expediente): lectura de las partes con su identificación,
 * comparación de nombres con los clientes del despacho y del número judicial con los expedientes.
 * Todo aquí es puro (sin base de datos) para poder probarlo; la parte con base de datos está en demand-intake-db.ts.
 */
import { guessIdType, onlyDigits, validateId, type IdType } from "./cr-id";
import { PROCESSES, type DemandAnalysis } from "./demand-analysis";

export type PartyRole = "actor" | "demandado";
export type IntakeParty = {
  name: string;
  role: PartyRole;
  /** Identificación tal como aparece en la demanda (con guiones), si se encontró cerca del nombre. */
  idRaw: string | null;
};

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Palabras que no distinguen a una persona o empresa de otra. */
const FILLER = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "sa", "s", "a", "srl", "ltda", "limitada", "sociedad", "anonima", "cia", "co", "inc"]);

export function nameTokens(name: string): string[] {
  return fold(name)
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !FILLER.has(t));
}

/** Parecido entre dos nombres, de 0 a 1 (palabras en común sobre las del nombre más corto; sin importar el orden). */
export function nameSimilarity(a: string, b: string): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return 0;
  const sb = new Set(tb);
  const common = ta.filter((t) => sb.has(t)).length;
  return common / Math.min(ta.length, tb.length);
}

/** «Mismo nombre» a efectos de ofrecer un cliente existente: al menos dos palabras en común y casi todo coincide. */
export function isLikelySameName(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  const sb = new Set(tb);
  const common = ta.filter((t) => sb.has(t)).length;
  return common >= 2 && common / Math.min(ta.length, tb.length) >= 0.75;
}

const ID_PATTERN = String.raw`\b(\d-\d{3,4}-\d{4,6}|\d{9,12})\b`;

/**
 * Busca la identificación de cada parte: el primer número con forma de cédula en los 240 caracteres que siguen a su nombre
 * en el encabezado de la demanda (donde se identifica a las partes). Devuelve null si no hay uno claro.
 */
export function findPartyIds(text: string, parties: { name: string; role: PartyRole }[]): IntakeParty[] {
  const head = text.slice(0, 9000);
  return parties.map((p) => {
    const tokens = p.name.trim().split(/\s+/).filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    let idRaw: string | null = null;
    if (tokens.length) {
      const re = new RegExp(tokens.join(String.raw`\s+`), "i");
      const m = re.exec(head);
      if (m) {
        const after = head.slice(m.index + m[0].length, m.index + m[0].length + 240);
        // Se corta donde empieza otra parte para no tomar su cédula.
        const cut = after.search(/\b(?:contra|demandad[oa]|actor[a]?|en\s+contra)\b/i);
        const scope = cut > 12 ? after.slice(0, cut) : after;
        const found = new RegExp(ID_PATTERN).exec(scope);
        if (found) idRaw = found[1];
      }
    }
    return { name: p.name, role: p.role, idRaw };
  });
}

/** La identificación leída, normalizada y con su tipo; null si no es una cédula válida (se pide corregirla en la revisión). */
export function parseIdentification(raw: string | null | undefined): { idType: IdType; value: string } | null {
  if (!raw) return null;
  const type = guessIdType(raw);
  if (!type) return null;
  const v = validateId(type, raw);
  return v.ok ? { idType: type, value: v.value } : null;
}

/** Número de expediente judicial comparable: sin espacios ni guiones, en mayúsculas («21-000123-0164-FA» = «210001230164FA»). */
export function normalizeCaseNumber(raw: string | null | undefined): string {
  const t = (raw ?? "").toUpperCase();
  // Los números judiciales empiezan por dígitos («21-000123-0164-CI»): se descarta lo que venga antes («Expediente N.º»).
  const i = t.search(/\d/);
  return i < 0 ? "" : t.slice(i).replace(/[^0-9A-ZÑ]/g, "");
}

/** Partes que lee el análisis, como lista con su rol. */
export function partiesOf(analysis: DemandAnalysis): { name: string; role: PartyRole }[] {
  return [
    ...analysis.plaintiffs.map((name) => ({ name, role: "actor" as const })),
    ...analysis.defendants.map((name) => ({ name, role: "demandado" as const })),
  ];
}

/** Título propuesto para el expediente: «Proceso — Cliente contra Otra parte» (según de qué lado esté el cliente). */
export function proposeMatterTitle(analysis: DemandAnalysis, ours: IntakeParty | null, others: IntakeParty[]): string {
  const label = PROCESSES[analysis.process]?.label ?? "Demanda";
  const other = others.map((o) => o.name).slice(0, 2).join(" y ");
  const kind = label.replace(/^Proceso\s+/i, "");
  const cap = kind.charAt(0).toUpperCase() + kind.slice(1);
  if (!ours) return cap.slice(0, 200);
  const line = ours.role === "demandado" ? `${ours.name} (demandado/a)${other ? ` — demanda de ${other}` : ""}` : `${ours.name}${other ? ` contra ${other}` : ""}`;
  return `${cap}: ${line}`.slice(0, 200);
}

export { onlyDigits };
