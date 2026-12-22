/**
 * Conflicto de intereses: ¿la contraparte de un caso es cliente del despacho, o un cliente nuevo ya aparece como contraparte?
 * Compara nombres sin tildes, sin mayúsculas y sin palabras que no distinguen (de, la, S.A., sociedad…), y cédulas sin guiones.
 */

const STOP = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "sa", "s", "a", "sociedad", "anonima", "limitada", "ltda", "srl", "cia", "compania", "corporacion", "corp", "inc", "sr", "sra", "don", "dona", "cedula", "ced"]);

export function nameTokens(raw: string | null | undefined): string[] {
  const t = (raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !STOP.has(w));
  return [...new Set(t)];
}

/**
 * Dos nombres coinciden si comparten al menos dos palabras que distinguen y todas las de uno están en el otro
 * (así «Inversiones Mora» coincide con «Inversiones Mora y Asociados», pero «Juan Mora» no con «Ana Mora»).
 * Un solo nombre de una palabra solo coincide con otro idéntico de una palabra.
 */
export function namesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = nameTokens(a);
  const y = nameTokens(b);
  if (x.length === 0 || y.length === 0) return false;
  if (x.length === 1 || y.length === 1) return x.length === y.length && x[0] === y[0];
  const [small, big] = x.length <= y.length ? [x, y] : [y, x];
  const bigSet = new Set(big);
  return small.every((w) => bigSet.has(w));
}

export const digitsOf = (s: string | null | undefined) => (s ?? "").replace(/\D+/g, "");

/** ¿La cédula aparece escrita dentro de un texto (por ejemplo, la «parte contraria» con la cédula al lado)? */
export function textMentionsId(text: string | null | undefined, taxId: string | null | undefined): boolean {
  const id = digitsOf(taxId);
  if (id.length < 8) return false;
  return digitsOf(text).includes(id);
}

export type Conflict = {
  kind: "contraparte_es_cliente" | "cliente_es_contraparte";
  /** Texto listo para mostrar. */
  text: string;
  href: string | null;
  restricted: boolean;
};

/** Texto para los expedientes que la persona no puede ver (existen, pero no se detallan). */
export const restrictedConflictText = (n: number) =>
  `${n === 1 ? "Hay 1 expediente restringido" : `Hay ${n} expedientes restringidos`} del despacho que podría${n === 1 ? "" : "n"} coincidir. Consulta con quien lo lleva antes de aceptar el caso.`;
