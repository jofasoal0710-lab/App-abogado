/**
 * Plantillas de mensajes editables (WhatsApp y correo). El despacho escribe el texto con campos entre llaves,
 * por ejemplo «Hola {nombre}»; la app los llena con los datos de cada caso. Sin texto propio se usa el de siempre.
 */
export type TemplateKey = "estado_caso" | "cita_invitacion" | "cita_recordatorio_dia" | "cita_recordatorio_hora" | "cobro_amable" | "cobro_firme" | "cobro_ultimo";

type VarDef = { name: string; hint: string; sample: string };
export type TemplateDef = { key: TemplateKey; title: string; where: string; vars: VarDef[]; defaultText: string };

const COBRO_VARS: VarDef[] = [
  { name: "nombre", hint: "Primer nombre (o nombre completo si es una empresa)", sample: "Ana" },
  { name: "nombre_completo", hint: "Nombre completo del cliente", sample: "Ana Mora Prueba" },
  { name: "frase_facturas", hint: "«una factura pendiente» o «facturas pendientes»", sample: "una factura pendiente" },
  { name: "facturas_ref", hint: "«la siguiente factura» o «las siguientes facturas»", sample: "la siguiente factura" },
  { name: "facturas", hint: "La lista de facturas con su monto y vencimiento", sample: "• Factura FAC-0001: ₡150 000,00, vencida el 01/12/2026" },
  { name: "total", hint: "Total adeudado", sample: "₡150 000,00" },
  { name: "despacho", hint: "Nombre del despacho", sample: "Despacho de ejemplo" },
  { name: "abogada", hint: "Quien envía el mensaje", sample: "Lucía Fernández" },
];

export const TEMPLATES: TemplateDef[] = [
  {
    key: "estado_caso",
    title: "Estado del caso (mensaje al cliente)",
    where: "Expediente → Mensaje al cliente",
    vars: [
      { name: "nombre", hint: "Primer nombre del cliente (o nombre completo si es una empresa)", sample: "Ana" },
      { name: "asunto", hint: "Título del expediente", sample: "Reclamación de cantidad" },
      { name: "expediente", hint: "Número del expediente", sample: "EXP-2026-0001" },
      { name: "estado", hint: "Estado actual, en minúscula", sample: "en curso" },
      { name: "audiencia", hint: "La próxima audiencia, o «Por ahora no hay audiencias programadas.»", sample: "Próxima audiencia: lunes 28 de diciembre, 11:00 a. m. Le confirmaremos los detalles unos días antes." },
      { name: "portal", hint: "Aviso del portal del cliente (vacío si no está compartido)", sample: "Puede ver el estado y los documentos compartidos en su portal de cliente, con el enlace que le enviamos." },
      { name: "abogada", hint: "Quien envía el mensaje", sample: "Lucía Fernández" },
      { name: "despacho", hint: "Nombre del despacho", sample: "Despacho de ejemplo" },
    ],
    defaultText: "Hola, {nombre}:\n\nLe escribo para contarle cómo va su caso «{asunto}» (expediente {expediente}).\nEstado actual: {estado}.\n{audiencia}\n{portal}\n\nSi tiene alguna duda, con gusto le ayudamos.\n\nSaludos,\n{abogada}\n{despacho}",
  },
  {
    key: "cita_invitacion",
    title: "Invitación a una cita en video",
    where: "Citas en video → mensaje de invitación",
    vars: [
      { name: "saludo", hint: "«Hola Ana,» (o «Hola,»)", sample: "Hola Ana," },
      { name: "abogada", hint: "Quien invita", sample: "Lucía Fernández" },
      { name: "despacho", hint: "Nombre del despacho", sample: "Despacho de ejemplo" },
      { name: "cuando", hint: "El día y la hora de la cita, ya redactado", sample: "Quedamos para el martes 22 de diciembre, 3:00 p. m. (unos 30 minutos)." },
      { name: "enlace", hint: "El enlace de la sala", sample: "https://ejemplo.cr/cita?t=abc" },
      { name: "apertura", hint: "Cuándo se abre el enlace (vacío si no hay hora)", sample: "El enlace se abre 15 minutos antes. Al abrirlo podrá confirmar su asistencia y añadir la cita a su calendario." },
    ],
    defaultText: "{saludo} le escribe {abogada}, de {despacho}.\n{cuando}\nEnlace de la cita: {enlace}\n{apertura}\nSolo necesita su teléfono o computadora con cámara y micrófono. No necesita cuenta ni instalar nada.",
  },
  {
    key: "cita_recordatorio_dia",
    title: "Recordatorio de cita (el día anterior)",
    where: "Citas en video → recordatorio",
    vars: [
      { name: "saludo", hint: "«Hola Ana,» (o «Hola,»)", sample: "Hola Ana," },
      { name: "cuando", hint: "Día y hora de la cita", sample: "martes 22 de diciembre, 3:00 p. m." },
      { name: "enlace", hint: "El enlace de la sala", sample: "https://ejemplo.cr/cita?t=abc" },
    ],
    defaultText: "{saludo} le recuerdo que mañana tenemos nuestra cita en video ({cuando}).\nEntre desde este enlace: {enlace}\nSi no puede conectarse, avíseme por este medio.",
  },
  {
    key: "cita_recordatorio_hora",
    title: "Recordatorio de cita (una hora antes)",
    where: "Citas en video → recordatorio",
    vars: [
      { name: "saludo", hint: "«Hola Ana,» (o «Hola,»)", sample: "Hola Ana," },
      { name: "hora", hint: "Hora de la cita", sample: "3:00 p. m." },
      { name: "enlace", hint: "El enlace de la sala", sample: "https://ejemplo.cr/cita?t=abc" },
    ],
    defaultText: "{saludo} le recuerdo que dentro de una hora, a las {hora}, tenemos nuestra cita en video.\nEntre desde este enlace: {enlace}\nSi no puede conectarse, avíseme por este medio.",
  },
  {
    key: "cobro_amable",
    title: "Cobro: tono amable",
    where: "Cobros → mensaje de cobro",
    vars: COBRO_VARS,
    defaultText: "Hola {nombre}, ¿cómo está? Le escribimos de {despacho} para recordarle, con cariño, que tiene {frase_facturas}:\n\n{facturas}\n\nTotal: {total}.\n\nSi ya realizó el pago, por favor envíenos el comprobante y disculpe la molestia. Cualquier consulta, con gusto le atendemos.\n\n{abogada}\n{despacho}",
  },
  {
    key: "cobro_firme",
    title: "Cobro: tono firme",
    where: "Cobros → mensaje de cobro",
    vars: COBRO_VARS,
    defaultText: "Estimado(a) {nombre_completo}:\n\nA la fecha no hemos recibido el pago de {facturas_ref}:\n\n{facturas}\n\nTotal adeudado: {total}.\n\nLe solicitamos cancelar el saldo en los próximos 8 días naturales o comunicarse con nosotros para acordar un plan de pago. Si ya pagó, envíenos el comprobante.\n\n{abogada}\n{despacho}",
  },
  {
    key: "cobro_ultimo",
    title: "Cobro: último aviso",
    where: "Cobros → mensaje de cobro",
    vars: COBRO_VARS,
    defaultText: "Estimado(a) {nombre_completo}:\n\nÚLTIMO AVISO DE COBRO. Pese a nuestros recordatorios anteriores, sigue pendiente:\n\n{facturas}\n\nTotal adeudado: {total}.\n\nSi el saldo no se cancela o no recibimos una propuesta de pago en los próximos 5 días hábiles, el despacho se verá obligado a valorar las acciones de cobro que correspondan. Preferimos resolverlo de común acuerdo.\n\n{abogada}\n{despacho}",
  },
];

export const TEMPLATE_KEYS = TEMPLATES.map((t) => t.key);
export const isTemplateKey = (k: string): k is TemplateKey => (TEMPLATE_KEYS as string[]).includes(k);
export const templateDef = (k: TemplateKey) => TEMPLATES.find((t) => t.key === k)!;
export const MAX_TEMPLATE_LENGTH = 4000;

const PLACEHOLDER = /\{([a-z_]+)\}/g;

/** Campos entre llaves que usa un texto. */
export function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

/** Campos que no existen para esa plantilla (para avisar al guardar y no mandar «{nombr}» a un cliente). */
export function unknownPlaceholders(key: TemplateKey, body: string): string[] {
  const known = new Set(templateDef(key).vars.map((v) => v.name));
  return placeholdersIn(body).filter((p) => !known.has(p));
}

/**
 * Llena los campos. Una línea que solo tenía un campo vacío (por ejemplo «{portal}» sin portal) se quita, y no quedan
 * más de dos saltos seguidos.
 */
export function fillTemplate(body: string, vars: Record<string, string>): string {
  const lines = body.split(/\r?\n/).flatMap((line) => {
    const had = placeholdersIn(line);
    const filled = line.replace(PLACEHOLDER, (m, n: string) => (n in vars ? vars[n] : m));
    if (had.length > 0 && filled.trim() === "") return [];
    return [filled];
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function sampleVars(key: TemplateKey): Record<string, string> {
  return Object.fromEntries(templateDef(key).vars.map((v) => [v.name, v.sample]));
}
