/**
 * Sugerencias al subir varios documentos: categoría según el nombre del archivo y un nombre claro cuando el del teléfono
 * no dice nada («IMG_20261221_1032.jpg»). Es solo una sugerencia: la persona puede cambiarla antes de subir.
 */
export const UPLOAD_CATEGORIES = ["Demanda / escrito", "Contrato", "Sentencia / resolución", "Prueba", "Correspondencia", "Identificación", "Poder", "Otros"] as const;

const RULES: [RegExp, (typeof UPLOAD_CATEGORIES)[number]][] = [
  [/(cedula|dni|pasaporte|licencia|identific|carnet)/, "Identificación"],
  [/(poder|mandato|apoderado)/, "Poder"],
  [/(sentencia|resolucion|\bauto\b|\bvoto\b|fallo|\bacta\b)/, "Sentencia / resolución"],
  [/(demanda|escrito|recurso|contestacion|apelacion|memorial|incidente|denuncia|querella)/, "Demanda / escrito"],
  [/(contrato|convenio|arrendamiento|alquiler|escritura|promesa)/, "Contrato"],
  [/(carta|correo|e-?mail|oficio|notificacion|citacion|requerimiento)/, "Correspondencia"],
  [/(prueba|foto|captura|screenshot|factura|recibo|comprobante|transferencia|certificacion)/, "Prueba"],
];

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Categoría sugerida, o null si el nombre no dice nada. */
export function suggestCategory(fileName: string): string | null {
  const n = plain(fileName.replace(/\.[^.]+$/, "")).replace(/[_\-.]+/g, " ");
  for (const [re, cat] of RULES) if (re.test(n)) return cat;
  return null;
}

/** ¿El nombre es de los que pone el teléfono o el escáner (IMG_0042, WhatsApp Image…, solo números)? */
export function isGenericName(fileName: string): boolean {
  const base = plain(fileName.replace(/\.[^.]+$/, "")).replace(/[_\-.]+/g, " ").trim();
  if (/^(whatsapp (image|video|document)|imagen de whatsapp|documento de whatsapp)/.test(base)) return true;
  return /^(img|dsc|dscn|pxl|mvimg|screenshot|captura de pantalla|scan|escaneo|escaneado|photo|foto|image|imagen|doc|document|documento|file|archivo)[\s\d]*$/.test(base) || /^[\d\s]+$/.test(base);
}

/** Nombre sugerido: el mismo si ya dice algo; si es genérico, «Categoría AAAA-MM-DD (n).ext». */
export function suggestName(fileName: string, category: string | null, dateISO: string, n: number): string {
  if (!isGenericName(fileName)) return fileName;
  const ext = /\.[^.]+$/.exec(fileName)?.[0]?.toLowerCase() ?? "";
  const label = category && category !== "Otros" ? category.replace(/\s*\/.*$/, "") : "Documento";
  return `${label} ${dateISO}${n > 1 ? ` (${n})` : ""}${ext}`;
}
