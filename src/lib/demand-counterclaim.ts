/**
 * Contrademanda (reconvención) dentro de la contestación. Base: CPC art. 38.1 (solo en el escrito de contestación, conexa
 * con la demanda, con los mismos requisitos de la demanda y, salvo ley en contrario, solo en procesos ordinarios) y art. 35.1
 * (hechos numerados, fundamento jurídico, prueba, pretensiones claras y estimación justificada). Es un borrador: no decide por la abogada.
 */
import { PROCESSES, type ProcessKind } from "./demand-analysis";

export type Counterclaim = {
  enabled: boolean;
  /** Un hecho por línea. */
  facts: string;
  /** Una pretensión por línea. */
  claims: string;
  /** Estimación justificada en moneda nacional (texto libre). */
  estimate: string;
  /** Un medio de prueba por línea. */
  evidence: string;
};

export const EMPTY_COUNTERCLAIM: Counterclaim = { enabled: false, facts: "", claims: "", estimate: "", evidence: "" };

export function sanitizeCounterclaim(raw: unknown): Counterclaim {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const txt = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\u0000/g, "").slice(0, max) : "");
  return { enabled: r.enabled === true, facts: txt(r.facts, 20_000), claims: txt(r.claims, 10_000), estimate: txt(r.estimate, 1_000), evidence: txt(r.evidence, 10_000) };
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

/** Valores que se suman al formulario «Contestación de demanda» (vacío si la contrademanda no está activada). */
export function counterclaimValues(c: Counterclaim | null | undefined): Record<string, string> {
  if (!c?.enabled) return {};
  return {
    reconvencionHechos: lines(c.facts).join("\n"),
    reconvencionPretensiones: lines(c.claims).join("\n"),
    reconvencionEstimacion: c.estimate.trim(),
    reconvencionPrueba: lines(c.evidence).join("\n"),
  };
}

export type CounterclaimWarning = { level: "alerta" | "aviso"; text: string };

/** Lo que conviene revisar antes de presentar la contrademanda, con el artículo que lo exige. */
export function counterclaimWarnings(process: ProcessKind, c: Counterclaim): CounterclaimWarning[] {
  if (!c.enabled) return [];
  const out: CounterclaimWarning[] = [];
  if (process !== "ordinario_civil") {
    out.push({
      level: "alerta",
      text: `La reconvención solo es admisible en los procesos ordinarios, salvo que la ley disponga otra cosa (CPC art. 38.1). Esta demanda es un «${PROCESSES[process].label.toLowerCase()}»: verifica que la ley de su materia la permita.`,
    });
  }
  if (!lines(c.facts).length) out.push({ level: "aviso", text: "Faltan los hechos: deben ir uno por uno, numerados y en orden cronológico (CPC art. 35.1 inciso 3)." });
  if (!lines(c.claims).length) out.push({ level: "aviso", text: "Faltan las pretensiones: deben formularse de forma clara, precisa e individualizada (CPC art. 35.1 inciso 7)." });
  if (!c.estimate.trim()) out.push({ level: "aviso", text: "Falta la estimación justificada en moneda nacional (CPC art. 35.1 inciso 8)." });
  if (!lines(c.evidence).length) out.push({ level: "aviso", text: "Falta la prueba de la contrademanda: se ofrece de forma detallada y ordenada (CPC art. 35.1 inciso 6)." });
  out.push({ level: "aviso", text: "La demanda y la reconvención deben ser conexas o consecuencia del resultado de la demanda, y la reconvención se presenta solo en este escrito (CPC art. 38.1). Con la contrademanda se concede a la otra parte un plazo igual al del emplazamiento para la réplica (art. 38.2)." });
  return out;
}
