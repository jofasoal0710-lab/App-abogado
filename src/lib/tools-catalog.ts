/**
 * Catálogo de las calculadoras de «Herramientas»: cada una se abre sola (/herramientas?h=<id>),
 * y la portada las muestra como tarjetas con favoritas, recientes, buscador y filtro por materia. Lógica pura.
 */
export type ToolArea = "laboral" | "procesal" | "civil" | "familia" | "penal" | "administrativo" | "comercial";

export const TOOL_AREAS: Record<ToolArea, string> = {
  laboral: "Laboral",
  procesal: "Procesal",
  civil: "Civil",
  familia: "Familia",
  penal: "Penal",
  administrativo: "Administrativo",
  comercial: "Comercial y tributario",
};

export type Tool = { id: string; title: string; summary: string; area: ToolArea; keywords: string };

export const TOOLS: Tool[] = [
  { id: "liquidacion", title: "Liquidación laboral", summary: "Preaviso, cesantía, vacaciones y aguinaldo al terminar la relación laboral.", area: "laboral", keywords: "despido renuncia prestaciones cesantia preaviso vacaciones aguinaldo salario codigo de trabajo" },
  { id: "plazo", title: "Vencimiento de un plazo procesal", summary: "Días hábiles con feriados de Costa Rica y cierre colectivo del Poder Judicial.", area: "procesal", keywords: "plazo vencimiento notificacion dias habiles feriados cpc 30.5 recurso termino" },
  { id: "civil", title: "Prescripción civil y amparo", summary: "Prescripción de acciones civiles y plazo para el recurso de amparo.", area: "civil", keywords: "prescripcion civil codigo civil credito deuda amparo sala constitucional" },
  { id: "familia", title: "Pensión alimentaria y plazos de familia", summary: "Cuota anual con aguinaldo y salario escolar, cuotas adeudadas, convenio de divorcio y unión de hecho.", area: "familia", keywords: "pension alimentaria cuota aguinaldo salario escolar adeudadas apremio divorcio convenio union de hecho" },
  { id: "prescripcion", title: "Prescripción penal", summary: "Prescripción de la acción penal y de la pena, con interrupciones.", area: "penal", keywords: "penal prescripcion accion pena delito prision multa interrupcion" },
  { id: "administrativo", title: "Administrativo y tránsito", summary: "Recursos administrativos, plazo para demandar en lo contencioso, silencio positivo y boletas.", area: "administrativo", keywords: "administrativo recurso revocatoria apelacion contencioso cpca silencio positivo boleta transito multa cosevi" },
  { id: "comercial", title: "Prescripción mercantil", summary: "Código de Comercio: cuatro años en general y uno en los casos del art. 984.", area: "comercial", keywords: "comercial mercantil prescripcion letra pagare cheque codigo de comercio" },
  { id: "alquileres", title: "Alquileres", summary: "Vencimiento del contrato, prórroga tácita y reajuste anual de la vivienda.", area: "civil", keywords: "alquiler arrendamiento inquilino contrato vencimiento prorroga reajuste aumento ley 7527" },
  { id: "tributario", title: "Prescripción tributaria", summary: "Código de Normas y Procedimientos Tributarios, arts. 51 a 54.", area: "comercial", keywords: "tributario hacienda impuesto prescripcion fisco tributaria" },
];

const BY_ID = new Map(TOOLS.map((t) => [t.id, t]));
export const getTool = (id: string | undefined | null): Tool | undefined => (id ? BY_ID.get(id) : undefined);

/** Qué herramienta corresponde a cada formulario («calc» del envío). */
const CALC_TO_TOOL: Record<string, string> = {
  liquidacion: "liquidacion",
  plazo: "plazo",
  prescripcion_civil: "civil",
  amparo: "civil",
  pension: "familia",
  familia_plazo: "familia",
  prescripcion: "prescripcion",
  pena: "prescripcion",
  administrativo: "administrativo",
  mercantil: "comercial",
  alquiler: "alquileres",
  reajuste: "alquileres",
  tributaria: "tributario",
};

/** La herramienta a mostrar: la pedida (?h=) o la del formulario enviado (?calc=). Sin ninguna, la portada. */
export function toolFromParams(sp: { h?: string; calc?: string }): Tool | undefined {
  return getTool(sp.h) ?? getTool(sp.calc ? CALC_TO_TOOL[sp.calc] : undefined);
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Filtra por texto (título, resumen y palabras clave, sin tildes) y por materia. */
export function filterTools(q: string, area?: ToolArea | ""): Tool[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return TOOLS.filter((t) => {
    if (area && t.area !== area) return false;
    const hay = fold(`${t.title} ${t.summary} ${t.keywords} ${TOOL_AREAS[t.area]}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Lista válida y sin repetidos (los ids desconocidos se descartan). */
export function cleanToolIds(ids: readonly string[] | null | undefined, max = TOOLS.length): string[] {
  const out: string[] = [];
  for (const id of ids ?? []) if (BY_ID.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, max);
}

/** Añade o quita una favorita. */
export function toggleFavorite(favs: readonly string[], id: string): string[] {
  if (!BY_ID.has(id)) return cleanToolIds(favs);
  return favs.includes(id) ? favs.filter((f) => f !== id) : cleanToolIds([...favs, id]);
}

export const RECENT_MAX = 3;
/** La recién usada pasa al principio; se guardan las 3 últimas. */
export function pushRecent(recent: readonly string[], id: string): string[] {
  if (!BY_ID.has(id)) return cleanToolIds(recent, RECENT_MAX);
  return cleanToolIds([id, ...recent.filter((r) => r !== id)], RECENT_MAX);
}

/** La calculadora que se sugiere desde un expediente, según su materia. */
const AREA_TO_TOOL: Record<string, string> = {
  laboral: "liquidacion",
  civil: "civil",
  familia: "familia",
  penal: "prescripcion",
  administrativo: "administrativo",
  mercantil: "comercial",
  fiscal: "tributario",
  inmobiliario: "alquileres",
};
export function toolForArea(area: string): Tool {
  return getTool(AREA_TO_TOOL[area]) ?? getTool("plazo")!;
}

/** Texto que se guarda en el expediente: encabezado con la calculadora y la fecha, y el resultado sin líneas vacías repetidas. */
export function resultNote(toolTitle: string, calculatedOn: string, resultText: string): string {
  const body = resultText
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""))
    .join("\n")
    .trim();
  return `Cálculo «${toolTitle}» (${calculatedOn}), orientativo: revisar en cada caso.\n\n${body}`.slice(0, 10000);
}

export type CaseData = { workStartedOn?: string | null; workEndedOn?: string | null; monthlySalaryCents?: number | null; alimonyCents?: number | null; lastNotified?: string | null };

/**
 * Valores iniciales de las calculadoras a partir de los datos del expediente. Solo rellena lo que falta
 * en la dirección (lo que escribió el usuario manda) y solo antes del primer cálculo.
 */
export function withCasePrefill<T extends Record<string, string | undefined>>(sp: T, data: CaseData | null): T {
  if (!data || sp.calc) return sp;
  const amount = (c?: number | null) => (c == null ? undefined : (c / 100).toFixed(2).replace(/\.00$/, ""));
  const fill: Record<string, string | undefined> = {
    ingreso: data.workStartedOn ?? undefined,
    salida: data.workEndedOn ?? undefined,
    salario: amount(data.monthlySalaryCents),
    cuota: amount(data.alimonyCents),
    notificado: data.lastNotified ?? undefined,
  };
  const out: Record<string, string | undefined> = { ...sp };
  for (const [k, v] of Object.entries(fill)) if (v && !out[k]) out[k] = v;
  return out as T;
}
