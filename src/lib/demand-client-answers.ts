/** Respuestas del cliente a cada hecho de la demanda (cuestionario del portal). Todo lo que llega se sanea aquí. */
import type { DemandAnalysis, FactAnswer } from "./demand-analysis";

export type ClientStance = "cierto" | "falso" | "parcial" | "nose";
export const STANCE_LABELS: Record<ClientStance, string> = { cierto: "Es cierto", falso: "No es cierto", parcial: "Es parcialmente cierto", nose: "No sé" };
/** Cómo se traduce lo que dijo el cliente a la respuesta formal al hecho (la abogada decide si la usa). */
export const STANCE_TO_ANSWER: Record<ClientStance, FactAnswer> = { cierto: "admito", falso: "rechazo", parcial: "variantes", nose: "desconozco" };

export type ClientAnswer = { stance: ClientStance; note: string; at: string };
export type ClientAnswers = Record<string, ClientAnswer>;

export const NOTE_MAX = 1000;

/** Solo números de hecho que existen, posiciones válidas y notas sin caracteres de control ni marcas. */
export function sanitizeClientAnswers(raw: unknown, analysis: DemandAnalysis, now: Date = new Date()): ClientAnswers {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ClientAnswers = {};
  for (const f of analysis.facts) {
    const v = r[String(f.n)];
    if (!v || typeof v !== "object") continue;
    const stance = (v as { stance?: unknown }).stance;
    if (typeof stance !== "string" || !(stance in STANCE_LABELS)) continue;
    const noteRaw = (v as { note?: unknown }).note;
    const note = typeof noteRaw === "string" ? noteRaw.replace(/[<>\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) : "";
    out[String(f.n)] = { stance: stance as ClientStance, note, at: now.toISOString() };
  }
  return out;
}

/** Une lo nuevo con lo ya guardado: lo que el cliente no tocó se conserva con su fecha. */
export function mergeClientAnswers(previous: unknown, incoming: ClientAnswers): ClientAnswers {
  const prev = previous && typeof previous === "object" ? (previous as ClientAnswers) : {};
  const out: ClientAnswers = { ...prev };
  for (const [k, v] of Object.entries(incoming)) {
    const old = prev[k];
    out[k] = old && old.stance === v.stance && old.note === v.note ? old : v;
  }
  return out;
}

export function answeredCount(answers: ClientAnswers | null | undefined, analysis: DemandAnalysis): number {
  return analysis.facts.filter((f) => answers?.[String(f.n)]).length;
}
