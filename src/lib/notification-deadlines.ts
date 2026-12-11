/**
 * «Llegó una notificación»: qué plazos corren según lo notificado. Solo plazos por días hábiles con su
 * artículo, los mismos que la calculadora de plazos ya cita (CPC, CPP y Código Procesal de Familia).
 * El cómputo es el de procedureDeadline: desde el día hábil siguiente, solo días hábiles, con feriados.
 */
import { procedureDeadline } from "./calculators";

export type ProcCode = "cpc" | "cpp" | "cpf";
export const PROC_CODES: Record<ProcCode, string> = {
  cpc: "Código Procesal Civil",
  cpp: "Código Procesal Penal",
  cpf: "Código Procesal de Familia",
};

export type NotifDeadline = { key: string; label: string; days: number; article: string };
export type NotifKind = { id: string; code: ProcCode; label: string; deadlines: NotifDeadline[] };

export const NOTIFICATION_KINDS: NotifKind[] = [
  { id: "cpc.auto", code: "cpc", label: "Auto o resolución", deadlines: [
    { key: "revocatoria", label: "Revocatoria", days: 3, article: "CPC art. 66.1" },
    { key: "apelacion", label: "Apelación del auto", days: 3, article: "CPC art. 67" },
  ] },
  { id: "cpc.sentencia", code: "cpc", label: "Sentencia de primera instancia", deadlines: [
    { key: "apelacion", label: "Apelación de la sentencia", days: 5, article: "CPC art. 67" },
  ] },
  { id: "cpc.segunda", code: "cpc", label: "Sentencia de segunda instancia", deadlines: [
    { key: "casacion", label: "Recurso de casación", days: 15, article: "CPC art. 69.3" },
  ] },
  { id: "cpc.ordinario", code: "cpc", label: "Traslado de la demanda (proceso ordinario)", deadlines: [
    { key: "contestar", label: "Contestar la demanda", days: 30, article: "CPC art. 102.1" },
  ] },
  { id: "cpc.sumario", code: "cpc", label: "Traslado de la demanda (proceso sumario)", deadlines: [
    { key: "contestar", label: "Contestar la demanda", days: 5, article: "CPC art. 103.2" },
  ] },
  { id: "cpc.monitorio", code: "cpc", label: "Resolución intimatoria (monitorio)", deadlines: [
    { key: "oposicion", label: "Oposición al monitorio", days: 5, article: "CPC art. 110.2" },
  ] },
  { id: "cpp.resolucion", code: "cpp", label: "Resolución", deadlines: [
    { key: "revocatoria", label: "Revocatoria", days: 3, article: "CPP art. 450" },
    { key: "apelacion", label: "Apelación de la resolución", days: 3, article: "CPP art. 453" },
  ] },
  { id: "cpp.sentencia", code: "cpp", label: "Sentencia", deadlines: [
    { key: "apelacion", label: "Apelación de la sentencia", days: 15, article: "CPP art. 460" },
  ] },
  { id: "cpp.apelacion", code: "cpp", label: "Sentencia del tribunal de apelación", deadlines: [
    { key: "casacion", label: "Recurso de casación", days: 15, article: "CPP art. 469" },
  ] },
  { id: "cpf.resolucion", code: "cpf", label: "Resolución", deadlines: [
    { key: "revocatoria", label: "Revocatoria o apelación", days: 3, article: "CPF arts. 99 y 100" },
  ] },
  { id: "cpf.demanda", code: "cpf", label: "Traslado de la demanda (proceso resolutivo familiar)", deadlines: [
    { key: "contestar", label: "Contestar la demanda", days: 8, article: "CPF art. 223" },
  ] },
  { id: "cpf.alimentos", code: "cpf", label: "Sentencia anticipada de alimentos", deadlines: [
    { key: "oposicion", label: "Oponerse a la sentencia anticipada", days: 5, article: "CPF art. 271" },
  ] },
  { id: "cpf.segunda", code: "cpf", label: "Sentencia de segunda instancia", deadlines: [
    { key: "casacion", label: "Recurso de casación", days: 10, article: "CPF art. 107" },
  ] },
];

export const getNotificationKind = (id: string | undefined | null) => NOTIFICATION_KINDS.find((k) => k.id === id);

/** El código que se ofrece primero según la materia del expediente. */
export function codeForArea(area: string): ProcCode {
  return area === "penal" ? "cpp" : area === "familia" ? "cpf" : "cpc";
}

/** Cierre colectivo de fin de año del Poder Judicial (orientativo; confirmarlo cada año). */
export function judicialClosure(notified: string): string[] {
  const out: string[] = [];
  const y0 = Number(notified.slice(0, 4));
  for (const y of [y0, y0 + 1]) for (const d of [`${y - 1}-12-24`, `${y - 1}-12-26`, `${y - 1}-12-27`, `${y - 1}-12-28`, `${y - 1}-12-29`, `${y - 1}-12-30`, `${y - 1}-12-31`, `${y}-01-02`]) out.push(d);
  return out;
}

export type ProposedDeadline = NotifDeadline & { due: string; title: string; explanation: string[] };

export function proposeDeadlines(kindId: string, notified: string, opts: { closure?: boolean } = {}): ProposedDeadline[] {
  const kind = getNotificationKind(kindId);
  if (!kind || !/^\d{4}-\d{2}-\d{2}$/.test(notified) || Number.isNaN(Date.parse(notified))) return [];
  const closedDays = opts.closure ? judicialClosure(notified) : [];
  return kind.deadlines.map((d) => {
    const r = procedureDeadline({ notified, amount: d.days, unit: "dias", closedDays });
    return { ...d, due: r.due, title: `${d.label} (${d.article})`, explanation: r.explanation };
  });
}
