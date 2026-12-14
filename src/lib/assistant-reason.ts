/**
 * «Razonamiento» del asistente sin IA externa: entender la pregunta (sinónimos y tipo de trámite),
 * sacar datos (fechas, cantidades, salario, antigüedad) y escoger el fragmento que responde.
 * Todo es puro y determinista (se prueba en tests/assistant-reason.test.ts).
 */
import { isDeadlineBase } from "./date-limits";
import { normalize } from "./assistant-intent";

/** Formas de preguntar → términos que aparecen en las leyes y en la base de conocimiento. */
const SYNONYMS: [RegExp, string][] = [
  [/\bapel(ar|o|e|amos|aron)\b/, "apelación"],
  [/\brecurr(ir|o|e|amos)\b|\bimpugn(ar|o)\b/, "recurso impugnación"],
  [/\bdespid(ieron|io|ido|ir|e)\b|\bme corrieron\b|\bliquidaron\b/, "despido cesantía preaviso"],
  [/\bliquidacion\b|\bprestaciones\b/, "preaviso cesantía vacaciones aguinaldo"],
  [/\brenunci(ar|o|e|a)\b/, "renuncia preaviso"],
  [/\bcobr(ar|o|e)\b|\bme deben\b|\bdeuda\b|\bpagare\b|\bletra de cambio\b|\bcheque\b/, "cobro monitorio obligaciones dinerarias"],
  [/\bdesalo(jo|jar)\b|\binquilino\b|\balquiler\b/, "desahucio arrendamiento"],
  [/\bcontest(ar|o|e)\b/, "contestar contestación"],
  [/\bcuanto tiempo\b|\bhasta cuando\b|\bque plazo\b|\bplazo para\b|\btermino para\b/, "plazo"],
  [/\bvacacion(es)?\b/, "vacaciones"],
  [/\baguinaldo\b|\bdecimo tercer\b/, "aguinaldo"],
  [/\bprescrib(e|ir|io)\b|\bprescripcion\b|\bse vence el derecho\b/, "prescripción"],
  [/\bferiado(s)?\b|\bdia libre\b|\basueto\b/, "feriados"],
  [/\bindice(s)?\b|\bindex\b/, "índice notarial"],
];

export function expandQuery(question: string): string {
  const n = normalize(question);
  const extra = SYNONYMS.filter(([re]) => re.test(n)).map(([, t]) => t);
  return [question, ...extra].join(" ");
}

/** Plazos procesales frecuentes, para responder «¿cuánto tengo para…?» y calcular la fecha. */
/** Materia penal: la pregunta menciona el proceso penal (los plazos son otros que en el civil). */
const PENAL = String.raw`(penal\w*|delito|imputad\w*|fiscal\w*|querell\w*|acusad\w*|tribunal de juicio)`;
/** El patrón y, en cualquier lugar de la pregunta, una palabra del proceso penal. */
const both = (a: string) => new RegExp(String.raw`^(?=.*\b${PENAL}\b).*\b${a}\b`);

/** Materia de familia: proceso resolutivo familiar, pensiones, divorcio… (Código Procesal de Familia). */
const FAMILIA = String.raw`(familia\w*|pension\w*|alimentari\w*|alimentos|divorcio|separacion judicial|custodia|responsabilidad parental|union de hecho|interrelacion|resolutivo familiar|sentencia anticipada)`;
const fam = (a: string) => new RegExp(String.raw`^(?=.*\b${FAMILIA}\b).*\b${a}\b`);

/** Contencioso-administrativo y procedimiento administrativo (CPCA, LGAP). */
const ADM = String.raw`(contencios\w*|administrativ\w*|lgap|cpca|municipalidad|ministerio|institucion publica|jerarca)`;
const adm = (a: string) => new RegExp(String.raw`^(?=.*\b${ADM}\b).*\b${a}\b`);
/** Violencia doméstica (Ley 7586). */
const VD = String.raw`(violencia domestica|medidas? de proteccion|agresor\w*)`;
const vd = (a: string) => new RegExp(String.raw`^(?=.*\b${VD}\b).*\b${a}\b`);
/** Tributario (CNPT). */
const TRIB = String.raw`(tribut\w*|hacienda|liquidacion de oficio|traslado de cargos|tribunal fiscal|impuestos?)`;
const trib = (a: string) => new RegExp(String.raw`^(?=.*\b${TRIB}\b).*\b${a}\b`);

export const PROCEDURAL_DEADLINES = [
  // Tránsito: diez días hábiles desde el día siguiente a la confección de la boleta (Ley 9078 art. 163).
  { key: "boleta_transito", match: /\b(boleta\w*|multa de transito|parte de transito|cosevi)\b/, days: 10, label: "impugnar una boleta de tránsito ante el Cosevi", ref: "Ley 9078 art. 163", rule: "Regla: art. 163 de la Ley de Tránsito (diez días hábiles improrrogables desde el día siguiente a la confección de la boleta). Pon la fecha de la boleta como fecha de notificación." },
  // Violencia doméstica: apelación en tres días hábiles; no suspende las medidas (Ley 7586 art. 15).
  { key: "apelacion_violencia", match: vd(String.raw`apela\w*`), days: 3, label: "apelar la resolución sobre medidas de protección (no suspende las medidas)", ref: "Ley 7586 art. 15", rule: "Regla: art. 15 de la Ley contra la Violencia Doméstica (tres días hábiles; la apelación no suspende la ejecución de las medidas)." },
  // Tributario: revocatoria potestativa contra la liquidación de oficio en 30 días hábiles (CNPT art. 145).
  { key: "revocatoria_tributaria", match: trib(String.raw`(revocatoria|recurr\w*|impugn\w*)`), days: 30, label: "presentar la revocatoria contra la liquidación de oficio de Hacienda", ref: "CNPT art. 145", rule: "Regla: art. 145 del CNPT (treinta días hábiles desde la notificación; luego cabe apelación ante el Tribunal Fiscal Administrativo, art. 156)." },
  // Contencioso-administrativo (CPCA) y recursos administrativos (LGAP: días hábiles, art. 256).
  { key: "casacion_contenciosa", match: adm("casacion"), days: 15, label: "recurso de casación en lo contencioso-administrativo", ref: "CPCA art. 139", rule: "Regla: art. 139 del CPCA (quince días hábiles desde el día hábil siguiente a la notificación a todas las partes)." },
  { key: "contestacion_contenciosa", match: adm(String.raw`contest\w*`), days: 30, label: "contestar la demanda contencioso-administrativa (15 días hábiles si el actor aportó el expediente administrativo certificado)", ref: "CPCA art. 63", rule: "Regla: art. 63 del CPCA (treinta días hábiles; quince si se aportó copia certificada del expediente administrativo)." },
  { key: "recurso_administrativo", match: adm(String.raw`(revocatoria|revocar|apela\w*|recurs\w*)`), days: 3, label: "revocatoria o apelación contra el acto final administrativo (contra otros actos: veinticuatro horas)", ref: "LGAP art. 346", rule: "Regla: arts. 346 y 256 de la LGAP (tres días hábiles desde el día siguiente a la última notificación)." },
  // Familia (CPF): desde el día hábil siguiente a la notificación a todas las partes; solo días hábiles (art. 73).
  { key: "oposicion_sentencia_anticipada", match: fam(String.raw`(oposicion|oponer\w*)`), days: 5, label: "oponerse a la sentencia anticipada de pensión alimentaria", ref: "CPF art. 271" },
  { key: "casacion_familia", match: fam("casacion"), days: 10, label: "recurso de casación en familia", ref: "CPF art. 107" },
  { key: "contestacion_familia", match: fam(String.raw`contest\w*`), days: 8, label: "contestar la demanda en el proceso resolutivo familiar", ref: "CPF art. 223" },
  { key: "apelacion_familia", match: fam(String.raw`apela\w*`), days: 3, label: "apelar en familia (contra autos, junto con la revocatoria; si se dictó en audiencia, en el acto)", ref: "CPF art. 100" },
  { key: "revocatoria_familia", match: fam(String.raw`(revocatoria|revocar)`), days: 3, label: "recurso de revocatoria en familia (en audiencia, en el mismo acto)", ref: "CPF art. 99" },
  // Proceso penal (CPP): los plazos por días cuentan solo días hábiles, desde el día siguiente a la notificación (art. 167).
  { key: "casacion_penal", match: both("casacion"), days: 15, label: "recurso de casación penal", ref: "CPP art. 469" },
  { key: "apelacion_sentencia_penal", match: both(String.raw`(apela\w*\b.*\bsentencia|sentencia\b.*\bapela\w*)`), days: 15, label: "apelar una sentencia penal", ref: "CPP art. 460" },
  { key: "apelacion_auto_penal", match: both(String.raw`apela\w*`), days: 3, label: "apelar una resolución penal dictada por escrito (si se dictó en audiencia, se apela en la misma audiencia)", ref: "CPP art. 453" },
  { key: "revocatoria_penal", match: both(String.raw`(revocatoria|revocar)`), days: 3, label: "recurso de revocatoria en materia penal", ref: "CPP art. 450" },
  { key: "casacion", match: /\bcasacion\b/, days: 15, label: "recurso de casación", ref: "CPC art. 69.3" },
  { key: "apelacion_sentencia", match: /\bapela\w*\b.*\bsentencia\b|\bsentencia\b.*\bapela\w*\b/, days: 5, label: "apelar una sentencia", ref: "CPC art. 67" },
  { key: "apelacion_auto", match: /\bapela\w*\b/, days: 3, label: "apelar un auto", ref: "CPC art. 67" },
  { key: "revocatoria", match: /\brevocatoria\b|\brevocar\b/, days: 3, label: "recurso de revocatoria (auto escrito)", ref: "CPC art. 66.1" },
  { key: "monitorio", match: /\bmonitorio\b|\bintimatoria\b|\boponer\w*\b.*\bcobro\b/, days: 5, label: "cumplir u oponerse en el monitorio", ref: "CPC art. 110.2" },
  { key: "sumario", match: /\bsumario\b/, days: 5, label: "contestar en el proceso sumario", ref: "CPC art. 103.2" },
  { key: "ordinario", match: /\bcontest\w*\b/, days: 30, label: "contestar en el proceso ordinario", ref: "CPC art. 102.1" },
] as const;

export function detectProcedure(question: string) {
  const n = normalize(question);
  return PROCEDURAL_DEADLINES.find((p) => p.match.test(n)) ?? null;
}

/** Fecha mencionada: «20/11», «20/11/2026», «2026-11-20», «hoy», «ayer». */
export function extractDate(question: string, today: string): string | null {
  const d = extractDateRaw(question, today);
  return d && isDeadlineBase(d) ? d : null;
}

function extractDateRaw(question: string, today: string): string | null {
  const n = normalize(question);
  if (/\bhoy\b/.test(n)) return today;
  if (/\bayer\b/.test(n)) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  const isoM = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(question);
  if (isoM) return `${isoM[1]}-${isoM[2]}-${isoM[3]}`;
  const dm = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(question);
  if (dm) {
    const day = Number(dm[1]);
    const month = Number(dm[2]);
    let year = dm[3] ? Number(dm[3]) : Number(today.slice(0, 4));
    if (year < 100) year += 2000;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

/** «plazo de 5 días», «3 meses», «un año». */
export function extractDuration(question: string): { amount: number; unit: "dias" | "meses" | "anos" } | null {
  const n = normalize(question).replace(/\bun\b|\buna\b/g, "1");
  const m = /\b(\d{1,3})\s*(dias?|meses|mes|anos?)\b/.exec(n);
  if (!m) return null;
  const unit = m[2].startsWith("dia") ? "dias" : m[2].startsWith("mes") ? "meses" : "anos";
  return { amount: Number(m[1]), unit };
}

/** Antigüedad y salario para la liquidación: «3 años y 7 meses», «salario de 600 000», «gana ₡450.000». */
export function extractSettlement(question: string): { years: number; months: number; salary: number | null; justCause: boolean } | null {
  const n = normalize(question);
  const y = /\b(\d{1,2})\s*anos?\b/.exec(n);
  const mo = /\b(\d{1,2})\s*mes(es)?\b/.exec(n);
  if (!y && !mo) return null;
  // El salario: el número grande (≥ 10 000) que aparezca, aceptando separadores de miles.
  const nums = [...question.matchAll(/(\d{1,3}(?:[ . ,]\d{3})+|\d{5,})(?:[.,]\d{1,2})?/g)].map((m) => Number(m[1].replace(/[ . ,]/g, "")));
  const salary = nums.filter((v) => v >= 10_000).sort((a, b) => b - a)[0] ?? null;
  const justCause = /\brenunci|\bjusta causa\b|\bcon causa\b/.test(n) && !/\bsin justa causa\b|\bsin causa\b/.test(n);
  return { years: y ? Number(y[1]) : 0, months: mo ? Number(mo[1]) : 0, salary, justCause };
}

/** Raíz aproximada en español (para comparar «apelar» con «apelación», «plazos» con «plazo»). */
export function stem(word: string): string {
  const w = normalize(word);
  for (const suf of ["aciones", "amiento", "imiento", "acion", "iones", "mente", "ion", "ando", "iendo", "ados", "idos", "adas", "idas", "ado", "ido", "ada", "ida", "ar", "er", "ir", "es", "os", "as", "a", "o", "e", "s"]) {
    if (w.length - suf.length >= 4 && w.endsWith(suf)) return w.slice(0, -suf.length);
  }
  return w;
}

const STOPWORDS = new Set(
  "el la los las un una unos unas de del al a en y o u que para por con sin se su sus lo le les me mi mis tu te es son fue ser hay como cual cuales cuanto cuanta cuantos cuantas cuando donde quien que esto esta este estos estas ese esa eso muy mas menos ya no si tengo tiene tienen puedo puede debo debe hacer hace dice segun sobre entre".split(" "),
);

export function keywords(text: string): string[] {
  return [...new Set(normalize(text).split(" ").filter((w) => w.length > 2 && !STOPWORDS.has(w)).map(stem))];
}

/**
 * El párrafo (o línea de lista) que mejor responde: el que comparte más raíces con la pregunta.
 * Si nada destaca, el comienzo del texto.
 */
export function bestPassage(body: string, question: string, maxLength = 700): string {
  const q = new Set(keywords(question));
  const parts = body
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  let best = { score: 0, i: 0 };
  parts.forEach((p, i) => {
    const score = keywords(p).filter((k) => q.has(k)).length;
    if (score > best.score) best = { score, i };
  });
  // El párrafo elegido y, si es una línea de lista, su encabezado (la línea anterior que termina en «:»).
  let out = parts[best.i] ?? body;
  if (best.score > 0 && best.i > 0 && /^[-•\d]/.test(out) && /:$/.test(parts[best.i - 1])) out = `${parts[best.i - 1]}\n${out}`;
  if (best.score === 0) out = parts.slice(0, 2).join("\n");
  return out.length > maxLength ? `${out.slice(0, maxLength).replace(/\s+\S*$/, "")}…` : out;
}
