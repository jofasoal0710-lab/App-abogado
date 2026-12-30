/**
 * Motor de formularios: cada formulario define sus campos y cómo se redacta el documento con ellos.
 * Puro (sin base de datos): se usa al generar, al corregir y al descargar.
 */
export type FieldType = "text" | "textarea" | "list" | "date" | "select";

/** Datos que se pueden rellenar solos a partir del expediente, el cliente y quien redacta. */
export type AutoKey =
  | "cliente.nombre"
  | "cliente.cedula"
  | "cliente.estadoCivil"
  | "cliente.sexo"
  | "cliente.domicilio"
  | "cliente.correo"
  | "expediente.juzgado"
  | "expediente.numero"
  | "expediente.contraparte"
  | "expediente.titulo"
  | "expediente.fundamentos"
  | "abogado.nombre"
  | "abogado.carne"
  | "abogado.correo"
  | "notario.nombre"
  | "notario.oficina"
  | "notario.numero"
  | "notario.tomo"
  | "notario.folio"
  | "fecha";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  auto?: AutoKey;
  hint?: string;
  required?: boolean;
  /** Solo para type «select»: las opciones a elegir (value es lo que se guarda y se escribe en el documento). */
  options?: { value: string; label: string }[];
};

/** Bloques del documento: títulos centrados, párrafos, listas numeradas (PRIMERO, SEGUNDO…) y firma. */
export type Block =
  | { t: "titulo"; text: string }
  | { t: "encabezado"; text: string }
  | { t: "p"; text: string }
  | { t: "seccion"; text: string }
  /** Título menor dentro de una sección (por ejemplo «Prueba documental» dentro de PRUEBA). */
  | { t: "subtitulo"; text: string }
  /** Puntos numerados «PRIMERO:», «SEGUNDO:»… Con `prefix`, «AL HECHO PRIMERO:». */
  | { t: "ordinales"; items: string[]; prefix?: string }
  | { t: "firma"; lines: string[] };

export type Values = Record<string, string>;

export type FormTemplate = {
  key: string;
  /** «escrito» = escritos de proceso del abogado; «escritura» = instrumentos notariales. */
  kind: "escrito" | "escritura";
  category: string;
  title: string;
  description: string;
  fields: Field[];
  render: (v: Values) => Block[];
};

export const BLANK = "________";

/** Valor de un campo, o una línea en blanco si falta (para completarlo a mano después). */
export function val(v: Values, name: string): string {
  const s = (v[name] ?? "").trim();
  return s || BLANK;
}

/** Texto multilínea → líneas no vacías (los hechos, las pretensiones…). */
export function lines(v: Values, name: string): string[] {
  return (v[name] ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim())
    .filter(Boolean);
}

const ORDINALS = ["PRIMERO", "SEGUNDO", "TERCERO", "CUARTO", "QUINTO", "SEXTO", "SÉPTIMO", "OCTAVO", "NOVENO", "DÉCIMO"];
export function ordinal(i: number): string {
  return ORDINALS[i] ?? `${i + 1}.º`;
}

/** «PRIMERO» o, con prefijo, «AL HECHO PRIMERO». */
export function ordinalLabel(i: number, prefix?: string): string {
  return prefix ? `${prefix} ${ordinal(i)}` : ordinal(i);
}

/** Fecha «AAAA-MM-DD» en letras de calendario: «19 de noviembre de 2026». */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim() || BLANK;
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
  return `${Number(m[3])} de ${months[Number(m[2]) - 1]} de ${m[1]}`;
}

/** Texto plano del documento (para buscar, copiar o el registro). */
export function toPlainText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.t === "ordinales") return b.items.map((it, i) => `${ordinalLabel(i, b.prefix)}: ${it}`).join("\n");
      if (b.t === "firma") return b.lines.join("\n");
      return b.text;
    })
    .join("\n\n");
}

/** Valores iniciales: los que vienen guardados y, si no, los automáticos. */
export function initialValues(tpl: FormTemplate, auto: Partial<Record<AutoKey, string>>, saved?: Values): Values {
  const out: Values = {};
  for (const f of tpl.fields) out[f.name] = saved?.[f.name] ?? (f.auto ? (auto[f.auto] ?? "") : "");
  return out;
}

/** Limpia lo recibido del formulario: solo los campos del formulario, con un tamaño razonable. */
export function cleanValues(tpl: FormTemplate, raw: Record<string, unknown>): Values {
  const out: Values = {};
  for (const f of tpl.fields) {
    const v = raw[f.name];
    out[f.name] = typeof v === "string" ? v.slice(0, f.type === "text" || f.type === "date" ? 500 : 20000) : "";
  }
  return out;
}

export function missingRequired(tpl: FormTemplate, v: Values): string[] {
  return tpl.fields.filter((f) => f.required && !(v[f.name] ?? "").trim()).map((f) => f.label);
}

// ---------- Sexo de las partes: «soltera/soltero», «vecina/vecino» ----------

export type Sexo = "f" | "m" | "";
export function sexoDe(v: Values): Sexo {
  const s = (v.sexo ?? "").trim().toLowerCase();
  return s === "f" || s === "m" ? s : "";
}

/** «vecino(a)» → «vecina» o «vecino» según el sexo; sin sexo se deja «vecino(a)». */
export function porSexo(v: Values, masc: string, fem: string): string {
  const x = sexoDe(v);
  return x === "f" ? fem : x === "m" ? masc : `${masc}(${fem.startsWith(masc) ? fem.slice(masc.length) : fem.slice(-1)})`;
}

/** Estado civil «soltero/a», «casado/a»… escrito en femenino o masculino. «Unión de hecho» no cambia. */
export function estadoCivilPorSexo(texto: string, v: Values): string {
  const x = sexoDe(v);
  if (!x) return texto;
  return texto.replace(/\b(\p{L}+)o\/a\b/giu, (_m, raiz: string) => `${raiz}${x === "f" ? "a" : "o"}`);
}

// ---------- Prueba con subtítulos (documental, testimonial…) ----------

const TIPOS_PRUEBA = "documental|testimonial|pericial|confesional|de reconocimiento judicial|por informe|material|indiciaria";
export type GrupoPrueba = { titulo: string | null; items: string[] };

function tituloPrueba(t: string): string {
  const base = t.trim().replace(/^prueba\s+/i, "");
  return `Prueba ${base.charAt(0).toLowerCase()}${base.slice(1).toLowerCase()}`;
}

/**
 * Agrupa las líneas de prueba por tipo. Acepta un título en su propia línea («Testimonial:») y debajo sus elementos, o
 * el tipo como prefijo de cada línea («Testimonial: Hilda Ramírez»). Las líneas sin tipo van sin título.
 */
export function agruparPrueba(texto: string): GrupoPrueba[] {
  const grupos: GrupoPrueba[] = [];
  let actual: GrupoPrueba | null = null;
  const abrir = (titulo: string | null) => {
    const ya = grupos.find((g) => g.titulo === titulo);
    actual = ya ?? { titulo, items: [] };
    if (!ya) grupos.push(actual);
  };
  const heading = new RegExp(`^(?:prueba\\s+)?(${TIPOS_PRUEBA})\\s*:?\\s*$`, "i");
  const prefijo = new RegExp(`^(?:prueba\\s+)?(${TIPOS_PRUEBA})\\s*:\\s*(.+)$`, "i");
  for (const raw of texto.split(/\r?\n/)) {
    const linea = raw.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim();
    if (!linea) continue;
    const h = heading.exec(linea);
    if (h) { abrir(tituloPrueba(h[1])); continue; }
    const p = prefijo.exec(linea);
    if (p) { abrir(tituloPrueba(p[1])); actual!.items.push(p[2].trim()); continue; }
    if (!actual) abrir(null);
    actual!.items.push(linea);
  }
  return grupos.filter((g) => g.items.length > 0);
}
