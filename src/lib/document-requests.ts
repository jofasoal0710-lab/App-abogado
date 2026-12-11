/**
 * Pedidos de documentos al cliente: listas sugeridas según la materia del expediente y la lectura de
 * lo que el abogado escribe a mano. Sin acceso a la base de datos (se prueba aparte).
 */

export type Area = "civil" | "penal" | "laboral" | "mercantil" | "familia" | "administrativo" | "fiscal" | "inmobiliario" | "otros";

const COMMON = ["Copia de la cédula de identidad (por ambos lados)"];

/** Documentos que se suelen pedir en cada materia. El abogado marca los que necesita. */
export const REQUEST_CHECKLISTS: Record<Area, string[]> = {
  laboral: [...COMMON, "Contrato de trabajo (si existe)", "Últimas colillas o comprobantes de pago de salario", "Carta de despido o de renuncia", "Constancia de salarios de la CCSS", "Mensajes o correos con el patrono sobre el despido", "Liquidación recibida (si la hubo)"],
  familia: [...COMMON, "Certificación de nacimiento de los hijos", "Certificación de matrimonio", "Comprobantes de gastos de los hijos (escuela, salud, alimentación)", "Constancia de salario propia", "Información de los ingresos de la otra parte (si la tiene)", "Resolución de pensión anterior (si existe)"],
  penal: [...COMMON, "Copia de la denuncia o de la citación", "Resoluciones recibidas del Ministerio Público o del juzgado", "Pruebas que tenga (fotos, mensajes, recibos)", "Nombres y teléfonos de posibles testigos", "Dictámenes médicos (si los hay)"],
  civil: [...COMMON, "Contrato o documento de la obligación", "Facturas, letras o pagarés", "Comprobantes de pago o de cobro", "Correspondencia con la otra parte", "Notificaciones o resoluciones recibidas"],
  mercantil: [...COMMON, "Personería jurídica vigente de la sociedad", "Contratos con la otra parte", "Facturas electrónicas relacionadas", "Estados de cuenta", "Correspondencia comercial"],
  inmobiliario: [...COMMON, "Número de finca o certificación registral", "Plano catastrado", "Escritura o título de propiedad", "Recibos de impuestos municipales al día", "Contrato de arrendamiento (si aplica)"],
  administrativo: [...COMMON, "Resolución o acto administrativo recibido", "Notificación con su fecha", "Recursos presentados antes", "Correspondencia con la institución"],
  fiscal: [...COMMON, "Declaraciones presentadas", "Requerimientos o traslados de cargos de Hacienda", "Facturas y comprobantes del período", "Estados financieros"],
  otros: [...COMMON, "Documentos relacionados con el asunto", "Notificaciones o resoluciones recibidas"],
};

export const MAX_REQUEST_ITEMS = 20;
export const MAX_ITEM_LABEL = 160;
/** Archivos que un mismo enlace del portal puede subir en 24 horas (frena abusos de un enlace filtrado). */
export const PORTAL_UPLOADS_PER_DAY = 25;

export function checklistFor(area: string): string[] {
  return REQUEST_CHECKLISTS[(area in REQUEST_CHECKLISTS ? area : "otros") as Area];
}

/**
 * Une lo marcado de la lista sugerida y lo escrito a mano (una línea por documento): limpia espacios,
 * quita viñetas y repeticiones (sin distinguir mayúsculas) y respeta el máximo.
 */
export function parseRequestItems(checked: string[], extra: string): { ok: true; items: string[] } | { ok: false; error: string } {
  const lines = [...checked, ...extra.split(/\r?\n/)]
    .map((l) => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const items: string[] = [];
  for (const l of lines) {
    const k = l.toLocaleLowerCase("es");
    if (seen.has(k)) continue;
    seen.add(k);
    if (l.length > MAX_ITEM_LABEL) return { ok: false, error: `Cada documento debe tener como máximo ${MAX_ITEM_LABEL} caracteres.` };
    items.push(l);
  }
  if (!items.length) return { ok: false, error: "Marca o escribe al menos un documento." };
  if (items.length > MAX_REQUEST_ITEMS) return { ok: false, error: `Como máximo ${MAX_REQUEST_ITEMS} documentos por pedido.` };
  return { ok: true, items };
}

/** Texto listo para WhatsApp o correo avisando al cliente del pedido. */
export function requestMessage(o: { clientName: string; matterTitle: string; items: string[]; firmName: string; note?: string | null }): string {
  const first = o.clientName.split(/\s+/)[0] ?? o.clientName;
  return [
    `Hola, ${first}. Para avanzar con «${o.matterTitle}» necesitamos estos documentos:`,
    ...o.items.map((i) => `• ${i}`),
    ...(o.note ? ["", o.note] : []),
    "",
    "Puede subirlos desde el portal del cliente, en el enlace que le compartimos. Si tiene dudas, escríbanos.",
    o.firmName,
  ].join("\n");
}
