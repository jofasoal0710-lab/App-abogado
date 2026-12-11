/**
 * Aprendizaje local del asistente: un clasificador bayesiano ingenuo (naive Bayes) que corre dentro
 * de la app. Aprende de frases de ejemplo y de las correcciones del despacho («no era eso, buscaba
 * Plazos»). Nada sale del servidor y no se usa ningún servicio externo.
 *
 * Lo que se guarda para aprender es la pregunta «enmascarada»: sin tildes, sin números, sin números
 * de expediente y sin palabras que no sean del español (así no quedan nombres propios ni cédulas).
 */
import { expRef, matchTemplate, normalize, stripCourtesy, subject, type Intent } from "./assistant-intent";

/** Tipos de pregunta que el asistente puede aprender (lo que la persona elige en «¿Qué buscabas?»). */
export const LEARNABLE = {
  plazos: "Plazos y agenda",
  resumen: "Resumen general",
  expedientes_activos: "Mis expedientes",
  expediente: "Un expediente",
  cliente: "Un cliente",
  facturas_pendientes: "Cobros pendientes",
  facturas_vencidas: "Facturas vencidas",
  consulta: "Pregunta jurídica",
  normativa: "Leyes y artículos",
  liquidacion: "Liquidación laboral",
  tarifa: "Honorarios",
  formularios: "Formularios y escritos",
  notaria: "Notaría",
  buscar: "Buscar en todo",
} as const;
export type LearnableKind = keyof typeof LEARNABLE;
export const LEARNABLE_KINDS = Object.keys(LEARNABLE) as LearnableKind[];
export function isLearnable(k: unknown): k is LearnableKind {
  return typeof k === "string" && Object.hasOwn(LEARNABLE, k);
}

/** Frases de partida: formas de preguntar que las reglas no siempre reconocen. */
export const SEED_EXAMPLES: Record<LearnableKind, string[]> = {
  plazos: [
    "que vence pronto", "que tengo pendiente esta semana", "que se me vence", "cuando es la proxima audiencia", "que tengo para hoy",
    "tengo algo urgente", "que hay en el calendario", "terminos que corren", "fechas importantes de la semana", "que me toca manana",
    "vencimientos proximos", "citas de la semana", "pendientes de los proximos dias", "que diligencias tengo",
  ],
  resumen: [
    "como va el despacho", "dame un panorama", "como estamos", "resumen del dia", "que novedades hay", "estado del bufete",
    "como va todo hoy", "un vistazo general", "balance general", "pon me al dia", "como nos fue esta semana", "como nos fue este mes",
  ],
  expedientes_activos: [
    "en que casos estoy trabajando", "cuantos asuntos llevamos", "lista de casos abiertos", "que juicios tengo", "mis asuntos",
    "procesos activos", "casos en tramite", "cuantos procesos hay", "que tramites llevo",
  ],
  expediente: [
    "como va el caso num", "estado del proceso num", "informacion del asunto num", "detalle del juicio num", "que paso con el expediente",
    "abre el caso", "datos del proceso",
  ],
  cliente: [
    "datos de contacto del cliente", "telefono del cliente", "correo del cliente", "quien es el cliente", "ficha del cliente",
    "donde vive el cliente", "busca al cliente", "informacion de la persona",
  ],
  facturas_pendientes: [
    "quien nos debe", "cuanto nos deben", "que falta por cobrar", "saldos pendientes", "dinero por cobrar", "cuentas por cobrar",
    "quien no ha pagado", "pagos pendientes", "que cobros hay", "plata pendiente",
  ],
  facturas_vencidas: [
    "facturas atrasadas", "cobros vencidos", "quien esta moroso", "deudas vencidas", "pagos atrasados", "morosidad", "clientes morosos",
    "cartera vencida", "quienes llevan meses sin pagar", "facturas que pasaron de su fecha de pago", "cuentas atrasadas",
  ],
  consulta: [
    "cuanto tiempo tengo para apelar", "que recurso procede contra una sentencia", "plazo para contestar una demanda", "puedo despedir sin responsabilidad",
    "que requisitos tiene un divorcio", "cuando prescribe una deuda", "como se calcula la pension alimentaria", "que es la cesantia",
    "derechos del trabajador despedido", "procede casacion", "que pasa si no contesto la demanda", "plazo de prescripcion de un delito",
    "como se tramita un amparo", "cuanto dura un proceso monitorio",
  ],
  normativa: [
    "que dice el articulo num del codigo de trabajo", "busca en el codigo civil", "texto de la constitucion", "que dice la ley sobre arrendamientos",
    "articulo del codigo de familia", "fundamento legal del despido", "que norma regula la pension", "codigo procesal civil", "articulos sobre prescripcion",
  ],
  liquidacion: [
    "calcula la liquidacion", "cuanto le toca al trabajador", "calcular prestaciones", "cuanto paga el patrono si despide",
    "liquidacion de num anos con salario de num", "cuanto es la cesantia de num anos", "aguinaldo y vacaciones proporcionales", "calculo de preaviso",
  ],
  tarifa: [
    "cuanto cobro por un divorcio", "honorarios de un traspaso", "cuanto se cobra por una escritura", "arancel para un proceso", "precio de una consulta",
    "tarifa minima del colegio", "cuanto cuesta un poder", "cuanto cobrar por un juicio laboral",
  ],
  formularios: [
    "modelos de escritos", "plantillas disponibles", "que machotes hay", "necesito un modelo de demanda", "redactar un escrito", "formato de recurso",
    "machote de poder", "ejemplo de contestacion",
  ],
  notaria: [
    "cuantas escrituras llevo", "numero de la siguiente escritura", "protocolo notarial", "indice notarial de la quincena", "testimonios pendientes",
    "en que folio voy", "ultimas escrituras",
  ],
  buscar: ["busca", "encuentra", "buscar en todo", "donde esta", "localiza"],
};


/** Vocabulario propio del asistente: las palabras de los ejemplos de partida (sin tildes). */
export const SEED_VOCAB: Set<string> = new Set(Object.values(SEED_EXAMPLES).flatMap((xs) => xs.flatMap((x) => x.split(" "))));

/** Abreviaturas de chat que se escriben así de verdad. */
const ABBREV: Record<string, string> = { q: "que", ke: "que", pa: "para", xq: "porque", pq: "porque", x: "por", tmb: "tambien", tb: "tambien", info: "informacion" };

/** Distancia de edición con intercambio de letras contiguas («plzao» → «plazo» = 1). */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/**
 * Corrige erratas hacia el vocabulario del asistente: «cobrro» → «cobro», «divorsio» → «divorcio».
 * Solo toca palabras que el diccionario no conoce y que están a 1 letra (2 si son largas) de UNA sola
 * palabra del vocabulario; si hay empate o duda, la deja igual (un apellido no se convierte en otra cosa).
 */
export function typoFixer(vocab: Iterable<string> = SEED_VOCAB, isWord: (w: string) => boolean = () => false): (w: string) => string | null {
  const base = [...new Set(vocab)].filter((w) => w.length >= 4 && /^[a-zñü]+$/.test(w));
  // También el plural de cada palabra («expedeintes» → «expedientes», no «expediente»).
  const words = [...new Set([...base, ...base.filter((w) => !w.endsWith("s")).map((w) => w + "s")])];
  return (w) => {
    if (ABBREV[w] && ABBREV[w] !== w) return ABBREV[w];
    if (w.length < 4 || !/^[a-zñü]+$/.test(w) || SEED_VOCAB.has(w) || isWord(w)) return null;
    const max = w.length >= 8 ? 2 : 1;
    let best: string | null = null;
    let bestD = max + 1;
    let tie = false;
    for (const v of words) {
      const dist = distance(w, v, max);
      if (dist < bestD) { best = v; bestD = dist; tie = false; }
      else if (dist === bestD && best !== v) tie = true;
    }
    return best && !tie && bestD <= max ? best : null;
  };
}

/** Texto con las erratas corregidas (en minúsculas y sin tildes), para volver a intentar con las reglas. */
export function fixTypos(text: string, isWord: (w: string) => boolean = () => false): string {
  const fix = typoFixer(SEED_VOCAB, isWord);
  return normalize(text).split(" ").map((w) => fix(w) ?? w).join(" ");
}

const STOP = new Set(
  "de del la el los las un una unos unas que a al y o en lo le les me mi mis se su sus te tu por para con es son hay esta este estos estas ese esa eso".split(" "),
);

/**
 * Deja la pregunta sin datos personales: sin tildes, números → «num», expedientes → «expref»,
 * y solo palabras del español o del vocabulario del asistente (así desaparecen nombres y apellidos).
 */
export function maskQuestion(text: string, keep: (w: string) => boolean, drop: (w: string) => boolean = () => false, fix: (w: string) => string | null = () => null): string {
  // Las muletillas («oiga», «licenciado,») y las cortesías del final («por favor») no dicen qué se pide.
  const n = normalize(stripCourtesy(text.slice(0, 300)))
    .replace(/\s+(por favor|porfa|porfis|gracias|muchas gracias)$/, "")
    .replace(/\S+@\S+/g, " ")
    .replace(/\bexp(?:ediente)?[\s-]*\d{4}[\s-]*\d{1,4}\b/g, " expref ")
    .replace(/\b20\d{2}-\d{1,4}\b/g, " expref ")
    .replace(/\d[\d\s.,]*/g, " num ");
  return n
    .split(/[^a-zñü]+/)
    .map((w) => (w && w !== "num" && w !== "expref" && (!keep(w) || ABBREV[w]) ? (fix(w) ?? w) : w))
    .filter((w) => w && (w === "num" || w === "expref" || (keep(w) && !drop(w))))
    .filter((w, i, a) => !(w === "num" && a[i - 1] === "num"))
    .join(" ")
    .slice(0, 200);
}

/** Palabras (sin las vacías) y pares de palabras seguidas: lo que «mira» el clasificador. */
export function features(masked: string): string[] {
  const words = masked.split(" ").filter((w) => w && !STOP.has(w));
  // Raíz aproximada: las 5 primeras letras («morosos»/«morosas», «vencimiento»/«vencen»).
  const stems = words.map((w) => (w.length > 5 ? w.slice(0, 5) : w));
  const out = [...stems];
  for (let i = 0; i + 1 < stems.length; i++) out.push(`${stems[i]}_${stems[i + 1]}`);
  return out;
}

/** Trozos de 3 letras de cada palabra: ayudan con conjugaciones y erratas («venza» ≈ «vence»). */
function grams(masked: string): string[] {
  const out: string[] = [];
  for (const w of masked.split(" ")) {
    if (!w || STOP.has(w) || w.length < 4) continue;
    const p = `^${w}`;
    for (let i = 0; i + 3 <= p.length; i++) out.push(`#${p.slice(i, i + 3)}`);
  }
  return out;
}
const allFeatures = (masked: string) => [...features(masked), ...grams(masked)];

export type Example = { text: string; kind: LearnableKind; weight?: number };
export type Model = {
  kinds: LearnableKind[];
  prior: Map<LearnableKind, number>;
  counts: Map<LearnableKind, Map<string, number>>;
  totals: Map<LearnableKind, number>;
  vocab: Set<string>;
  /** Correcciones del despacho: si una pregunta es casi igual, se usa directamente. */
  memory: { feats: Set<string>; kind: LearnableKind }[];
};

/** Entrena el clasificador con los ejemplos de partida y los del despacho (que pesan más). */
export function train(firm: Example[] = []): Model {
  const all: Example[] = [];
  for (const k of LEARNABLE_KINDS) for (const t of SEED_EXAMPLES[k]) all.push({ text: t, kind: k, weight: 1 });
  for (const e of firm) all.push({ ...e, weight: e.weight ?? 3 });
  const prior = new Map<LearnableKind, number>();
  const counts = new Map<LearnableKind, Map<string, number>>();
  const totals = new Map<LearnableKind, number>();
  const vocab = new Set<string>();
  for (const e of all) {
    const w = e.weight ?? 1;
    prior.set(e.kind, (prior.get(e.kind) ?? 0) + w);
    const c = counts.get(e.kind) ?? new Map<string, number>();
    for (const f of allFeatures(e.text)) {
      c.set(f, (c.get(f) ?? 0) + w);
      totals.set(e.kind, (totals.get(e.kind) ?? 0) + w);
      vocab.add(f);
    }
    counts.set(e.kind, c);
  }
  const memory = firm.map((e) => ({ feats: memoryFeatures(e.text), kind: e.kind })).filter((m) => m.feats.size > 0);
  return { kinds: LEARNABLE_KINDS.filter((k) => prior.has(k)), prior, counts, totals, vocab, memory };
}

export type Guess = { kind: LearnableKind; p: number };

/** Probabilidad de cada tipo de pregunta (de más a menos probable). Vacío si no reconoce ninguna palabra. */
export function classify(model: Model, masked: string): Guess[] {
  const known = features(masked).filter((f) => model.vocab.has(f));
  // Sin ninguna palabra conocida no se adivina (los trozos de letras solo afinan).
  if (!known.length) return [];
  const feats = [...known, ...grams(masked).filter((f) => model.vocab.has(f))];
  const priorTotal = [...model.prior.values()].reduce((a, b) => a + b, 0);
  const V = model.vocab.size;
  const scores = model.kinds.map((k) => {
    let s = Math.log((model.prior.get(k) ?? 0) / priorTotal);
    const c = model.counts.get(k)!;
    const tot = model.totals.get(k) ?? 0;
    for (const f of feats) s += Math.log(((c.get(f) ?? 0) + 1) / (tot + V));
    return { kind: k, s };
  });
  const max = Math.max(...scores.map((x) => x.s));
  const exp = scores.map((x) => ({ kind: x.kind, e: Math.exp(x.s - max) }));
  const sum = exp.reduce((a, b) => a + b.e, 0);
  return exp.map((x) => ({ kind: x.kind, p: x.e / sum })).sort((a, b) => b.p - a.p);
}

/** ¿Hay una corrección del despacho para una pregunta prácticamente igual? (Parecido ≥ 85 %.) */
/** Para comparar frases no cuentan los números ni los expedientes («hoy con 1-2345» ≈ «hoy»). */
const memoryFeatures = (masked: string) => new Set(features(masked.replace(/\b(num|expref)\b/g, " ").replace(/\s+/g, " ").trim()));

export function recall(model: Model, masked: string): LearnableKind | null {
  const f = memoryFeatures(masked);
  if (f.size === 0) return null;
  let best: { kind: LearnableKind; sim: number } | null = null;
  for (const m of model.memory) {
    let inter = 0;
    for (const x of f) if (m.feats.has(x)) inter++;
    const sim = inter / (f.size + m.feats.size - inter);
    if (sim >= 0.85 && (!best || sim > best.sim)) best = { kind: m.kind, sim };
  }
  return best?.kind ?? null;
}

/** Cuánto pesa un ejemplo según su origen: lo que una persona etiqueta pesa más que un 👍 que se dio sin corregir nada. */
export const SOURCE_WEIGHT: Record<string, number> = { confirmado: 1.5, correccion: 3, etiquetado: 4 };
export const weightOf = (source: string): number => SOURCE_WEIGHT[source] ?? 3;

export type Conflict = { a: { text: string; kind: LearnableKind }; b: { text: string; kind: LearnableKind }; sim: number };

/**
 * Pares de frases casi iguales con tipos distintos: una de las dos está mal, o el asistente nunca sabrá
 * qué contestar. Se muestran para que una persona decida cuál queda.
 */
export function findConflicts(examples: { text: string; kind: LearnableKind }[], min = 0.7, limit = 20): Conflict[] {
  const items = examples.map((e) => ({ e, f: memoryFeatures(e.text) })).filter((x) => x.f.size > 0);
  const out: Conflict[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i].e.kind === items[j].e.kind) continue;
      let inter = 0;
      for (const x of items[i].f) if (items[j].f.has(x)) inter++;
      const sim = inter / (items[i].f.size + items[j].f.size - inter);
      if (sim >= min) out.push({ a: items[i].e, b: items[j].e, sim });
    }
  }
  return out.sort((x, y) => y.sim - x.sim).slice(0, limit);
}

/** ¿La frase enmascarada dice algo que valga la pena revisar? (sin solo números o expedientes) */
export function worthReviewing(masked: string): boolean {
  return masked.split(/\s+/).some((w) => w.length > 0 && !/^(num|expref)$/.test(w));
}

/** Mínimo de confianza para que el modelo decida solo; por debajo, propone opciones. */
export const CONFIDENT = 0.6;
export const SUGGEST = 0.15;

/** Convierte el tipo elegido (o aprendido) en la intención concreta, sacando los datos de la frase. */
export function intentFromKind(kind: LearnableKind, text: string): Intent {
  const n = normalize(text);
  const ref = expRef(n);
  switch (kind) {
    case "plazos":
      return { kind: "plazos", days: /\bhoy\b/.test(n) ? 1 : /\bmanana\b/.test(n) ? 2 : /\bmes\b/.test(n) ? 31 : 7 };
    case "resumen":
      return { kind: "resumen" };
    case "expedientes_activos":
      return { kind: "expedientes_activos" };
    case "expediente": {
      const what = ref ?? subject(text, ["proceso", "asunto", "juicio", "como", "va", "abre", "paso", "detalle"]);
      return what ? { kind: "expediente", ref: what } : { kind: "expedientes_activos" };
    }
    case "cliente": {
      const who = subject(text, ["tiene", "tienen", "telefono", "correo", "contacto", "ficha", "quien", "busca", "donde", "vive", "persona"]);
      return who ? { kind: "cliente", query: who } : { kind: "buscar", query: subject(text) || text };
    }
    case "facturas_pendientes": {
      const who = subject(text, ["quien", "nos", "cuanto", "falta", "saldos", "saldo", "dinero", "cuentas", "pagos", "pago", "pagado", "plata", "ha", "no", "cobros"]);
      return { kind: "facturas_pendientes", client: who || null };
    }
    case "facturas_vencidas":
      return { kind: "facturas_vencidas" };
    case "consulta":
      return { kind: "consulta", question: text };
    case "normativa": {
      const art = /\bart(?:iculo|\.)?\s*(\d+(?:\s*bis)?)\b/.exec(n);
      const q = subject(text, ["ley", "leyes", "normativa", "norma", "normas", "busca", "buscar", "articulo", "articulos", "dice", "que", "texto", "fundamento", "legal", "regula"]);
      return { kind: "normativa", query: ref ? "" : (art ? q.replace(new RegExp(`\\b${art[1]}\\b`), "") : q).replace(/\s+/g, " ").trim(), ref, article: art ? art[1] : null };
    }
    case "liquidacion":
      return { kind: "liquidacion", question: text };
    case "tarifa":
      return { kind: "tarifa", question: text };
    case "formularios": {
      const t = matchTemplate(n);
      return t && /\b(genera|redacta|prepara|necesito|hacer|haz)\w*\b/.test(n) ? { kind: "generar", template: t, ref } : { kind: "formularios" };
    }
    case "notaria":
      return {
        kind: "notaria",
        what: /\b(siguiente|proxima|folio|tomo|numero)\b/.test(n) ? "proxima" : /\bindice|quincena\b/.test(n) ? "indice" : /\btestimonio/.test(n) ? "testimonios" : "ultimas",
      };
    case "buscar":
      return { kind: "buscar", query: subject(text, ["busca", "buscar", "encuentra", "donde", "localiza", "todo"]) || text };
  }
}

/** El tipo «aprendible» al que corresponde una intención de las reglas (o null si no se aprende). */
export function learnableOf(intent: Intent): LearnableKind | null {
  if (intent.kind === "generar" || intent.kind === "escritos") return "formularios";
  return isLearnable(intent.kind) ? intent.kind : null;
}
