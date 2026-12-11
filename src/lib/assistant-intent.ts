/**
 * Asistente del despacho: reconoce qué se le pregunta (sin inteligencia artificial ni servicios
 * externos: los datos de los clientes no salen de la aplicación). Solo interpreta el texto; las
 * respuestas se buscan en la base de datos respetando los permisos (ver assistant.ts).
 */
export type Intent =
  | { kind: "ayuda" }
  | { kind: "resumen" }
  | { kind: "expediente"; ref: string }
  | { kind: "cliente"; query: string }
  | { kind: "facturas_pendientes"; client: string | null }
  | { kind: "facturas_vencidas" }
  | { kind: "plazos"; days: number }
  | { kind: "expedientes_activos" }
  | { kind: "buscar"; query: string }
  /** Crear, modificar, borrar o consultar algo de la app («quiero ingresar un nuevo cliente»). */
  | { kind: "accion"; verb: ActionVerb; entity: ActionEntity; target: string }
  /** Pregunta jurídica (plazos, recursos, laboral…): base de conocimiento + leyes + cálculo de fechas. */
  | { kind: "consulta"; question: string }
  /** Cálculo de liquidación laboral a partir de la antigüedad y el salario. */
  | { kind: "liquidacion"; question: string }
  /** Honorarios: tarifario del despacho, arancel oficial y timbres («¿cuánto cobro por un traspaso?»). */
  | { kind: "tarifa"; question: string }
  | { kind: "formularios" }
  | { kind: "generar"; template: string | null; ref: string | null }
  | { kind: "escritos"; ref: string | null }
  | { kind: "notaria"; what: "proxima" | "ultimas" | "indice" | "testimonios" }
  | { kind: "normativa"; query: string; ref: string | null; article: string | null };

/** Palabras que identifican cada formulario (de lo más concreto a lo más general). */
const TEMPLATE_WORDS: [RegExp, string][] = [
  // Materias especiales antes que los genéricos («denuncia», «recurso», «demanda»).
  [/denuncia.*consumidor|consumidor.*denuncia|comision nacional del consumidor|meic/, "denuncia-consumidor"],
  [/medidas? de proteccion|violencia domestica/, "solicitud-medidas-proteccion"],
  [/boleta|multa de transito|parte de transito/, "impugnacion-boleta-transito"],
  [/desahucio|desalojo/, "demanda-desahucio"],
  [/no renovacion|no renovar|aviso.*(alquiler|arrendamiento)/, "aviso-no-renovacion-arrendamiento"],
  [/contencios/, "demanda-contencioso-administrativa"],
  [/(revocatoria|recurso).*(liquidacion de oficio|tributari|hacienda)|(liquidacion de oficio|tributari).*(revocatoria|recurso)/, "recurso-revocatoria-tributario"],
  [/(revocatoria|recurso|apelacion).*(administrativ|municipal|municipalidad|ministerio)|(administrativ|municipal\w*|ministerio).*(revocatoria|recurso|apelacion)/, "recurso-revocatoria-administrativo"],
  // Penales: «apelación de sentencia penal» no es el recurso civil.
  [/\bdenuncia\b/, "denuncia-penal"],
  [/\bquerella\b/, "querella-accion-privada"],
  [/apelacion.*sentencia.*penal|apelacion de sentencia penal|apelacion penal/, "apelacion-sentencia-penal"],
  [/medida alterna|conciliacion penal|suspension del proceso a prueba|reparacion integral/, "solicitud-medida-alterna"],
  [/prision preventiva/, "cese-prision-preventiva"],
  // Constitucional y cobro
  [/habeas/, "recurso-habeas-corpus"],
  [/amparo/, "recurso-amparo"],
  [/monitori[oa]|cobro de (una )?deuda|cobro judicial/, "demanda-monitoria"],
  // Familia
  [/apremio/, "solicitud-apremio-corporal"],
  [/pension|alimentos/, "demanda-pension-alimentaria"],
  [/convenio de divorcio|divorcio por mutuo|mutuo consentimiento/, "aprobacion-convenio-divorcio"],
  [/divorcio/, "demanda-divorcio"],
  [/union de hecho/, "reconocimiento-union-hecho"],
  [/demanda laboral|laboral/, "demanda-laboral"],
  [/contestacion|contestar/, "contestacion-demanda"],
  [/revocatoria|apelacion|recurso/, "recurso-revocatoria-apelacion"],
  [/medida cautelar|cautelar|embargo|anotacion de demanda/, "medida-cautelar"],
  [/desistimiento|desistir/, "desistimiento"],
  [/medio para notificaciones|senalamiento|notificaciones/, "senalamiento-medio"],
  [/generalisimo/, "poder-generalisimo"],
  [/poder especial|poder/, "poder-especial"],
  [/compraventa|traspaso|vehiculo|carro/, "compraventa-vehiculo"],
  [/declaracion jurada|declaracion/, "declaracion-jurada"],
  [/demanda/, "demanda-ordinaria-civil"],
];

export function matchTemplate(n: string): string | null {
  for (const [re, key] of TEMPLATE_WORDS) if (re.test(n)) return key;
  return null;
}

export function expRef(n: string): string | null {
  const exp = /\bexp(?:ediente)?[\s-]*(\d{4})[\s-]*(\d{1,4})\b/.exec(n) ?? /\b(20\d{2})-(\d{1,4})\b/.exec(n);
  return exp ? `EXP-${exp[1]}-${exp[2].padStart(4, "0")}` : null;
}

/** Minúsculas y sin tildes, para comparar sin depender de cómo se escriba. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[¿?¡!.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(
  "de del la el los las un una unos unas que cual cuales cuanto cuanta cuantos cuantas como esta estan es son hay me mi mis dame dime muestra muestrame ver quiero saber sobre para por con a al y o en su sus le les lo informacion info datos estado situacion cliente clientes expediente expedientes caso casos factura facturas debe deben pendiente pendientes cobrar cobro"
    .split(" "),
);

/** Lo que queda de una frase al quitar las palabras de la pregunta: el nombre buscado. */
export function subject(text: string, extraStop: string[] = []): string {
  const extra = new Set(extraStop);
  return normalize(text)
    .split(" ")
    .filter((w) => w && !STOP.has(w) && !extra.has(w))
    .join(" ")
    .trim();
}

export type ActionVerb = "crear" | "modificar" | "borrar" | "consultar";
export type ActionEntity = "cliente" | "expediente" | "evento" | "factura" | "documento" | "horas" | "nota" | "escritura" | "conocimiento" | "usuario" | "escrito" | "tarifario";

const VERBS: [RegExp, ActionVerb][] = [
  [/\b(crear|crea|creo|nuevo|nueva|agregar|agrega|agrego|anadir|anade|ingresar|ingresa|ingreso|registrar|registra|registro|dar de alta|alta de|abrir un|abrir una|subir|sube|cargar|hacer una?|hago una?|emitir una?)\b/, "crear"],
  [/\b(modificar|modifica|modifico|editar|edita|edito|cambiar|cambia|actualizar|actualiza|corregir|corrige)\b/, "modificar"],
  [/\b(borrar|borra|borro|eliminar|elimina|elimino|quitar|quita|dar de baja|anular)\b/, "borrar"],
  [/\b(ver|veo|encuentro|encontrar|consultar|consulta|mostrar|muestra|muestrame|listar|lista de|buscar|busca)\b/, "consultar"],
];
const ENTITIES: [RegExp, ActionEntity][] = [
  [/\bclientes?\b/, "cliente"],
  [/\bexpedientes?\b|\bcasos?\b|\basuntos?\b/, "expediente"],
  [/\b(eventos?|plazos?|audiencias?|citas?|reunion(es)?|tareas?|vencimientos?)\b/, "evento"],
  [/\bfacturas?\b/, "factura"],
  [/\b(documentos?|archivos?|pdf)\b/, "documento"],
  [/\bhoras\b|\btiempo trabajado\b/, "horas"],
  [/\bnotas?\b/, "nota"],
  [/\bescrituras?\b/, "escritura"],
  [/\b(conocimiento|entrada de conocimiento)\b/, "conocimiento"],
  [/\b(usuarios?|abogad[oa]s? al equipo|miembros? del equipo|persona al equipo)\b/, "usuario"],
  [/\bescritos?\b/, "escrito"],
  [/\b(tarifario|servicios? del tarifario|servicios? del despacho)\b/, "tarifario"],
];

/** «Quiero ingresar un nuevo cliente», «editar el expediente EXP-2026-0001», «borrar el plazo de mañana». */
export function parseAction(text: string): { verb: ActionVerb; entity: ActionEntity; target: string } | null {
  const n = normalize(text);
  const verb = VERBS.find(([re]) => re.test(n))?.[1];
  const ent = ENTITIES.map(([re, e]) => ({ e, i: n.search(re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0]?.e;
  if (!verb || !ent) return null;
  // Lo que queda después de la entidad es el nombre o la referencia («cliente Ana Pérez»).
  const m = ENTITIES.find(([, e]) => e === ent)![0].exec(n)!;
  const after = n.slice(m.index + m[0].length);
  const target = subject(after, ["nuevo", "nueva", "de", "del", "la", "el", "llamado", "llamada", "que", "se", "llama", "con", "datos", "por", "favor"]);
  return { verb, entity: ent, target };
}

const FEE_TOPIC =
  /\b(cuanto (cobro|cobrar|cobra|cobran|cobramos|se cobra|se cobran|debo cobrar|deberia cobrar|puedo cobrar|cuesta|vale|sale|es el minimo)|honorarios?|arancel|tarifas?|tarifario|hora profesional|timbres?|cobrar por|cobrarle (al cliente )?por|que cobro por|precio (de|por|del)|cuanto (le )?debo cobrar\w*|precio minimo|costo minimo|honorario minimo)\b/;

/** Temas jurídicos: la pregunta va a la base de conocimiento y a las leyes, no a los datos del despacho. */
const LEGAL_TOPIC =
  /\b(apela\w*|recurs\w*|revocatoria|casacion|contest\w*|monitorio|sumario|proceso ordinario|prescri\w*|cesantia|preaviso|aguinaldo|vacaciones|feriados?|despid\w*|despido|liquidacion|desahucio|arrendamiento|alquiler|notificad\w*|dias habiles|cuando vence|vence el plazo|cuanto tiempo tengo|cuanto tengo para|plazo para|renuncia\w*|indemniz\w*|jornada|horas extra|prision preventiva|medidas? alternas?|conciliacion|suspension del proceso|reparacion integral|procedimiento abreviado|abreviado|querella\w*|accion privada|instancia privada|delitos?|imputad\w*|divorci\w*|separacion judicial|pension alimentaria|pensiones|alimentos|cuota alimentaria|apremio\w*|gananciales|union de hecho|custodia|responsabilidad parental|patria potestad|interrelacion familiar|sentencia anticipada|amparo|habeas corpus|inconstitucionalidad|sala constitucional|inembargables?|responsabilidad civil|danos y perjuicios|contencios\w*|silencio positivo|silencio administrativo|lesividad|agotamiento|via administrativa|recurso de revision|boletas?|multa de transito|cosevi|puntos de la licencia|letras? de cambio|pagare\w*|cheque sin fondos|mercantil|consumidor\w*|retracto|inquilin\w*|reajuste|aumento del alquiler|prorroga tacita|tributari\w*|tribunal fiscal|liquidacion de oficio|violencia domestica|medidas de proteccion|pani|proceso especial de proteccion|sucesi\w*|cautelar\w*|rebeldia|cosa juzgada|usucapion|abandono de trabajo|embarazad\w*|salario minimo|prueba testimonial|nulidad\w*|caducidad)\b/;

/** Preguntas sobre el propio asistente («¿cómo funciona el asistente?», «¿en qué me puedes ayudar?»): se responden con la ayuda. */
const ABOUT_ASSISTANT =
  /\b(como (funciona|uso|se usa|trabajo con|puedo usar)|para que sirve|que (haces|sabes hacer)|en que (me )?(puedes|podes) (ayudar|colaborar))\b.*\b(asistente|chat|chatbot|sistema|programa|aplicacion|app)\b|\ben que (cosas )?me (puedes|podes) (ayudar|colaborar)\b/;

/** Saludo o charla sin pedido («buen día», «hola, cómo amanece»): no merece una respuesta inventada. */
export function isGreeting(raw: string): boolean {
  const n = normalize(raw.slice(0, 300));
  if (n.split(" ").length <= 3 || ABOUT_ASSISTANT.test(n)) return true;
  const m = /^(hola|buenas( tardes| noches| dias)?|buenos dias|buen dia|saludos|hey)\b\s*(.*)$/.exec(n);
  return !!m && /^(como (estas|esta usted|te va|andas|amanece)|que tal|todo bien|gracias)\b/.test(m[3].replace(/^(por favor|pues|doctor|doctora)\s+/, ""));
}

/** Muletillas y tratamientos del inicio que no cambian el pedido («oiga», «licenciado,», «a ver»). */
const COURTESY = new Set(["oiga", "oye", "disculpe", "perdone", "perdon", "mae", "diay", "licenciado", "licenciada", "lic", "doctor", "doctora", "dr", "dra", "jefe", "jefa", "compa", "pues", "ey"]);

/** Quita las muletillas del inicio (nunca deja la frase vacía). */
export function stripCourtesy(raw: string): string {
  const tokens = raw.trim().split(/\s+/);
  let i = 0;
  while (i < tokens.length - 1) {
    const t = normalize(tokens[i]);
    const two = i < tokens.length - 2 ? `${t} ${normalize(tokens[i + 1])}` : "";
    if (COURTESY.has(t)) i += 1;
    else if (two === "a ver") i += 2;
    else break;
  }
  return tokens.slice(i).join(" ");
}

export function parseIntent(raw: string): Intent {
  const text = raw.slice(0, 300);
  {
    const clean = stripCourtesy(text);
    if (clean !== text.trim() && clean) return parseIntent(clean);
  }
  const n = normalize(text);
  if (!n) return { kind: "ayuda" };
  // Saludo al inicio: «buenos dias, que hay de nuevo» se entiende por lo que sigue; solo el saludo es ayuda.
  const greet = /^(hola|muy buenas( tardes| noches| dias)?|muy buenos dias|buenas( tardes| noches| dias)?|buenos dias|buen dia|saludos|hey|ayuda|help|que puedes hacer|que sabes hacer|menu|opciones)\b\s*/.exec(n);
  if (greet) {
    const rest = n.slice(greet[0].length).replace(/^(por favor|pues|doctor|doctora|licenciado|licenciada|lic)\b\s*/, "").trim();
    if (rest.split(" ").length < 2 || /^(como (estas|esta usted|te va|andas|amanece)|que tal|todo bien|gracias)\b/.test(rest)) return { kind: "ayuda" };
    if (!/^(ayuda|help|que puedes hacer|que sabes hacer|menu|opciones)\b/.test(n)) return parseIntent(rest);
    return { kind: "ayuda" };
  }
  // Cobros por recibir
  if (/\b(por (recibir|cobrar)|falta\w* (por )?(recibir|cobrar))\b/.test(n) && !expRef(n)) {
    return /\b(vencid\w*|atrasad\w*|moros\w*|mora)\b/.test(n) ? { kind: "facturas_vencidas" } : { kind: "facturas_pendientes", client: null };
  }
  // Despedir o liquidar a quien se va
  if (/\b(aguinaldo|vacaciones|cesantia|preaviso)\b/.test(n) && /\b(empleado|trabajador\w*)\b/.test(n) && /\b(se va|se retira|sale|renuncia\w*|se despide)\b/.test(n)) return { kind: "liquidacion", question: text };

  // Honorarios y tarifas (antes que «escritura» o «hacer»: «¿cuánto cobro por hacer una escritura?»)
  if (FEE_TOPIC.test(n) && !expRef(n) && !/\bfacturas?\b/.test(n) && parseAction(text)?.entity !== "tarifario") return { kind: "tarifa", question: text };

  // Generar o redactar un escrito o escritura («genera una demanda laboral para EXP-2026-0001»)
  if (/\b(genera|generar|genere|redacta|redactar|redacte|prepara|preparar|hacer|haz|crea|crear|nuevo|nueva)\b/.test(n) && (matchTemplate(n) || /\b(escrito|escritura|formulario)\b/.test(n))) {
    return { kind: "generar", template: matchTemplate(n), ref: expRef(n) };
  }
  if (/\b(formularios?|machotes|plantillas|modelos)\b|\b(machote|plantilla|modelo|formato|ejemplo)s? (de|para)\b|\bborrador(es)? (de|para)\b|^que (formularios|modelos|machotes|plantillas)\b/.test(n)) return { kind: "formularios" };
  if (/\bescritos\b/.test(n)) return { kind: "escritos", ref: expRef(n) };
  // Notariado
  if (/\b(proxima|siguiente) escritura\b|\btomo\b|\bfolio\b/.test(n)) return { kind: "notaria", what: "proxima" };
  if (/\bindices?\b|\bquincena\b|\bindex\b/.test(n)) return { kind: "notaria", what: "indice" };
  if (/\btestimonios?\b/.test(n)) return { kind: "notaria", what: "testimonios" };
  if (/\b(escrituras|protocolo|ultima escritura)\b/.test(n)) return { kind: "notaria", what: "ultimas" };

  // Acciones sobre la app: crear, modificar, borrar o consultar (si no es una pregunta jurídica)
  {
    const a = parseAction(text);
    if (a && (a.verb !== "consultar" || /\b(como|donde)\b/.test(n)) && !(a.entity === "escrito" && a.verb === "crear")) return { kind: "accion", ...a };
  }

  // Cálculo de liquidación («cesantía de 3 años y 7 meses con salario de 600 000»)
  if (/\b(liquidacion|cesantia|prestaciones|preaviso|calcul\w*)\b/.test(n) && /\b\d+\s*(anos?|mes(es)?)\b/.test(n) && !/\bplazo\b/.test(n)) return { kind: "liquidacion", question: text };
  if (/\b(cuanto|cuanta|calcul\w*)\b/.test(n) && /\b(despid\w*|despido|trabajador\w*|emplead[oa]s?|patron\w*|renuncia\w*)\b/.test(n) && /\b\d+\s*(anos?|mes(es)?)\b/.test(n) && !/\b(plazo|dias para|tiempo)\b/.test(n)) return { kind: "liquidacion", question: text };
  if (/\bcalcul\w*\b/.test(n) && /\b(preaviso|cesantia|liquidacion|prestaciones|aguinaldo)\b/.test(n)) return { kind: "liquidacion", question: text };
  if (/\b(liquidacion|cesantia|prestaciones|preaviso|aguinaldo|vacaciones)\b/.test(n) && /\b(entro|ingreso|empezo|inicio|trabajo desde)\b.*\b(19|20)\d\d\b/.test(n)) return { kind: "liquidacion", question: text };
  if (/\b(pagar|toca|corresponde|debo|tengo que|hay que)\b.*\b(cesantia|preaviso|prestaciones|liquidacion)\b/.test(n) && /\b(despid\w*|despido|renuncia\w*|empleado|trabajador\w*)\b/.test(n) && !/\bfacturas?\b/.test(n)) return { kind: "liquidacion", question: text };
  if (/\b(emplead[oa]s?|trabajador\w*)\b/.test(n) && /\b(pagar|corresponde|le toca|debo|tengo que)\b/.test(n) && /\b(terminar|termina|finaliz\w*|fin de|se acaba)\b.*\b(relacion|contrato)\b/.test(n)) return { kind: "liquidacion", question: text };

  // «Norma sobre prescripción en el código civil», «¿dónde está regulada la usucapión?»: se pide la ley, no la explicación.
  if (/^(norma|normas|texto|ley|leyes|codigo)\b|^(busca|buscame|encuentra|muestrame|dame)\s+(el |la |los |las )?(articulos?|normas?|ley|leyes|texto)\b|^que (norma|ley|codigo)\b|\bregulad[oa]s?\b|\bdonde (esta|se encuentra|queda) (regulad|establecid)|\bdonde (esta|se encuentra|queda) (la |el )?(norma|ley|codigo|regulacion|articulo) (de|del|sobre)\b/.test(n) && !expRef(n) && !/\bart(iculo|\.)?\s*\d/.test(n) && !/\bexpedientes?\b|\bclientes?\b|\bfacturas?\b/.test(n)) {
    const query = subject(text, ["ley", "leyes", "normativa", "norma", "normas", "busca", "buscar", "articulo", "articulos", "sobre", "dice", "que", "texto", "regulada", "regulado", "donde", "esta"]);
    return { kind: "normativa", query, ref: null, article: null };
  }

  // Pregunta jurídica en lenguaje natural (no un artículo concreto ni un expediente)
  if (ABOUT_ASSISTANT.test(n)) return { kind: "ayuda" };
  if (/^(que (es|significa|son|quiere decir)|que (pasa|sucede|ocurre|hago|hace uno) (si|cuando)|cual es (la diferencia|el plazo|el procedimiento|el requisito)|como (funciona|se (interpone|tramita|presenta|calcula))|se puede|puede (el|un|una|la)|que diferencia hay|es legal)\b/.test(n) && !/\bexpedientes?\b|\bclientes?\b|\bfacturas?\b|\bdespacho\b|\bprotocolo\b/.test(n) && !expRef(n)) return { kind: "consulta", question: text };
  if (LEGAL_TOPIC.test(n) && !/\bexpedientes?\b|\bclientes?\b|\bfacturas?\b/.test(n) && !/\bart(iculo|\.)?\s*\d/.test(n) && !/\bley\s*\d/.test(n) && !expRef(n) && !/\b(esta semana|del mes|mis plazos|agenda)\b/.test(n)) return { kind: "consulta", question: text };

  // Normativa: «ley 7764», «código de familia», «normativa del EXP-2026-0001»
  if (/\b(ley|leyes|codigo|codigos|normativa|norma|normas|articulos?|constitucion|reglamento|fundamento)\b/.test(n)) {
    const art = /\bart(?:iculo|\.)?\s*(\d+(?:\s*bis)?)\b/.exec(n);
    const query = subject(text, ["ley", "leyes", "normativa", "norma", "normas", "busca", "buscar", "buscame", "buscarme", "dame", "muestrame", "mostrame", "encuentra", "necesito", "articulo", "articulos", "sobre", "fundamento", "derecho", "citada", "citadas", "dice", "que", "texto", "establece", "dispone"]);
    const cleaned = (art ? query.replace(new RegExp(`\\b${art[1]}\\b`), "") : query).replace(/^n\s*/, "").replace(/\s+/g, " ").trim();
    return { kind: "normativa", query: expRef(n) ? "" : cleaned, ref: expRef(n), article: art ? art[1].replace(/\s+/, " ") : null };
  }

  // Número de expediente (EXP-2026-0001, exp 2026-1, 2026-0001)
  const exp = /\bexp(?:ediente)?[\s-]*(\d{4})[\s-]*(\d{1,4})\b/.exec(n) ?? /\b(20\d{2})-(\d{1,4})\b/.exec(n);
  if (exp) return { kind: "expediente", ref: `EXP-${exp[1]}-${exp[2].padStart(4, "0")}` };

  if (/\b(resumen|como vamos|como va todo|estado general|panorama|novedades|como estamos|ponme al (tanto|dia)|ponerme al dia|al dia con todo|situacion actual|que esta pasando|como (anda|esta|va) (la oficina|el despacho|todo|el trabajo)|que tal (el|la) (trabajo|dia|despacho|oficina|semana)|como (nos|me) (fue|va|ha ido)|que hay de nuevo|reporte (rapido|del dia|general|de hoy)|como amanec\w+ (la oficina|el despacho|todo)|que me perdi|actualiz\w+(me)? (sobre|con) (todo|lo que)|lo que (paso|ha pasado) (mientras|hoy|esta semana))\b/.test(n)) return { kind: "resumen" };

  if (/\b(ir|voy|toca|asistir)\b.*\b(juzgados?|tribunal(es)?|corte)\b/.test(n) || (!/\bfacturas?\b|\bcobr/.test(n) && /\b(plazo|plazos|vencimiento|vencimientos|audiencia|audiencias|agenda|diligencias?|compromisos?|programad[oa]s?|proxim[oa]s? (dias|eventos)|esta semana|hoy|manana|fechas? limites?)\b/.test(n))) {
    const days = /\bhoy\b/.test(n) ? 1 : /\bmanana\b/.test(n) ? 2 : /\bmes\b/.test(n) ? 31 : 7;
    return { kind: "plazos", days };
  }

  if (/\bfacturas?\b|\bcobr|\bdeb[eo]n?\b|\bpendiente de pago\b|\bsaldo\b|\bdeudas?\b|\badeud\w*|\bmoros\w*|\bmora\b|\bpagos? (vencid|atrasad|pendient)\w*|\bque me paguen\b|\bno (nos|me) han (cancelado|pagado)\b|\bno me (han )?pagad\w*|\bcartera\b|\bcuentas por (cobrar|pagar)\b/.test(n)) {
    if (/\bmas de \d+ (dias|meses)\b/.test(n) && /\b(sin pagar|sin cancelar|impagas?|pendientes?)\b/.test(n)) return { kind: "facturas_vencidas" };
    const late = /\b(vencid\w*|vencieron|atrasad\w*|moros\w*|mora|fuera de plazo|pasaron (de )?(su )?fecha|pasado de fecha|ya deberian (estar )?(canceladas|pagadas|cobradas)|deberian estar (canceladas|pagadas))\b/;
    if (late.test(n) && !/\bde\s+(?!la\b|las\b|los\b|mis\b|su\b|clientes\b|pago\b|fecha\b|plazo\b|moros\w*)\w/.test(n.replace(/\b(vencid\w*|atrasad\w*)\b/, ""))) return { kind: "facturas_vencidas" };
    const who = subject(text, ["vencida", "vencidas", "emitida", "emitidas", "sin", "pagar", "pagada", "pagadas", "saldo", "tiene", "tienen", "todas", "todos", "cuanto", "nos", "no", "ya", "aun", "todavia", "clientes", "quienes", "quien", "han", "falta", "faltan", "paguen", "pagado", "pagados", "cancelado", "cancelados", "deben", "me"]);
    return { kind: "facturas_pendientes", client: who || null };
  }

  if (/\bexpedientes? (activos|abiertos|en curso|en tramite|vigentes)\b|\b(expedientes?|procesos|casos|juicios|asuntos|causas)\b.*\b(en tramite|en curso|vigentes|abiertos|activos)\b|\bcuantos (expedientes|casos|asuntos|juicios|procesos)\b|\bmis (expedientes|juicios|causas|asuntos|casos|procesos)\b|\bque (expedientes|casos|procesos|asuntos|juicios|causas) (tengo|llevo|manejo)\b|\b(todo|lo) (lo )?que (tengo|llevo|manejo) (activo|abierto|en tramite|vigente)\b|\ba mi cargo\b|\bexpedientes\b$/.test(n)) return { kind: "expedientes_activos" };

  if (/\b(telefono|celular|correo|email|direccion|cedula|contacto|ficha|datos|informacion|vive|quien es|localiz\w+|contactar|llamo|llamar)\b/.test(n) && !/\b(expediente|caso|asunto|proceso|juicio)s?\b/.test(n)) {
    const who = subject(text, ["telefono", "celular", "correo", "email", "direccion", "cedula", "contacto", "ficha", "tiene", "tienen", "vive", "quien", "contacto", "numero", "tienen", "como", "cual", "busca", "buscame", "localizo", "localizar", "contactar", "llamo", "llamar", "para"]);
    if (who) return { kind: "cliente", query: who };
  }
  if (/\bclientes?\b/.test(n)) {
    const who = subject(text, ["tiene", "tienen"]);
    if (who) return { kind: "cliente", query: who };
  }
  if (/\b(expediente|caso)\b/.test(n)) {
    const what = subject(text);
    if (what) return { kind: "expediente", ref: what };
    return { kind: "expedientes_activos" };
  }

  const q = subject(text);
  return q ? { kind: "buscar", query: q } : { kind: "ayuda" };
}
