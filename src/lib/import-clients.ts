/**
 * Importar clientes (y, si se quiere, un expediente por fila) desde una hoja de cálculo: qué columna es
 * cada dato, lectura de cédulas, fechas, materias y estados civiles, y revisión antes de guardar
 * (cédulas inválidas, repetidas en el archivo o que ya existen en el despacho). Sin base de datos.
 */
import { MARITAL_STATUS, guessIdType, validateId, type IdType, type MaritalStatus } from "./cr-id";
import { excelSerialToISO } from "./spreadsheet";

export const IMPORT_FIELDS = {
  name: { label: "Nombre o razón social", required: true, hints: ["nombre", "cliente", "razon social", "nombre completo", "name"] },
  taxId: { label: "Cédula / identificación", required: true, hints: ["cedula", "identificacion", "id", "dni", "dimex", "pasaporte", "ced"] },
  email: { label: "Correo", required: false, hints: ["correo", "email", "e-mail", "mail"] },
  phone: { label: "Teléfono", required: false, hints: ["telefono", "celular", "movil", "tel", "whatsapp"] },
  address: { label: "Dirección", required: false, hints: ["direccion", "domicilio", "senas"] },
  birthDate: { label: "Fecha de nacimiento", required: false, hints: ["nacimiento", "fecha de nacimiento", "fec nac"] },
  maritalStatus: { label: "Estado civil", required: false, hints: ["estado civil", "civil"] },
  notes: { label: "Notas del cliente", required: false, hints: ["notas", "observaciones", "comentarios"] },
  matterTitle: { label: "Expediente: asunto", required: false, hints: ["asunto", "caso", "expediente", "titulo", "proceso"] },
  matterArea: { label: "Expediente: materia", required: false, hints: ["materia", "area", "tipo de caso"] },
  court: { label: "Expediente: juzgado", required: false, hints: ["juzgado", "despacho judicial", "tribunal"] },
  courtCaseNumber: { label: "Expediente: número judicial", required: false, hints: ["numero judicial", "expediente judicial", "numero de expediente", "no. expediente"] },
  opposingParty: { label: "Expediente: contraparte", required: false, hints: ["contraparte", "demandado", "parte contraria"] },
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;
export type Mapping = Partial<Record<ImportField, number>>;

const AREAS = ["civil", "penal", "laboral", "mercantil", "familia", "administrativo", "fiscal", "inmobiliario", "otros"] as const;
export type ImportArea = (typeof AREAS)[number];

export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Propone qué columna es cada dato a partir de los títulos (sin repetir columnas). */
export function guessMapping(headers: string[]): Mapping {
  const used = new Set<number>();
  const out: Mapping = {};
  const hs = headers.map(fold);
  // Primero las coincidencias exactas, después las parciales; los campos más específicos antes.
  const order: ImportField[] = ["birthDate", "maritalStatus", "courtCaseNumber", "matterArea", "matterTitle", "opposingParty", "court", "email", "phone", "address", "taxId", "notes", "name"];
  for (const exact of [true, false]) {
    for (const f of order) {
      if (out[f] !== undefined) continue;
      const hints = IMPORT_FIELDS[f].hints.map(fold);
      const i = hs.findIndex((h, idx) => !used.has(idx) && hints.some((k) => (exact ? h === k : (` ${h} `).includes(` ${k} `))));
      if (i >= 0) {
        out[f] = i;
        used.add(i);
      }
    }
  }
  return out;
}

export function parseDate(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(v))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += y > 30 ? 1900 : 2000;
  } else if (/^\d{4,5}(\.\d+)?$/.test(v)) return excelSerialToISO(Math.floor(Number(v)));
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

export function parseArea(raw: string): ImportArea | null {
  const f = fold(raw);
  if (!f) return null;
  const syn: [RegExp, ImportArea][] = [
    [/labor|trabaj|despido|cesant/, "laboral"],
    [/famil|divorc|pension|alimen|custod|guard/, "familia"],
    [/penal|delito|crim|denuncia/, "penal"],
    [/mercant|comerc|socied|empres/, "mercantil"],
    [/administ|contencios|municip|estado/, "administrativo"],
    [/fiscal|tribut|hacienda|impuest/, "fiscal"],
    [/inmob|propied|finca|registr|arrend|alquil|desahu/, "inmobiliario"],
    [/civil|cobro|monitor|contrat|danos|sucesi/, "civil"],
  ];
  for (const [re, a] of syn) if (re.test(f)) return a;
  return (AREAS as readonly string[]).includes(f) ? (f as ImportArea) : "otros";
}

export function parseMarital(raw: string): MaritalStatus | null {
  const f = fold(raw);
  if (!f) return null;
  if (/union/.test(f)) return "union_hecho";
  if (/solter/.test(f)) return "soltero";
  if (/casad/.test(f)) return "casado";
  if (/separad/.test(f)) return "separado";
  if (/divorc/.test(f)) return "divorciado";
  if (/viud/.test(f)) return "viudo";
  return null;
}

export type PreviewRow = {
  line: number; // número de fila en la hoja (la 1 son los títulos)
  status: "nuevo" | "existe" | "repetido" | "error";
  messages: string[];
  client: { type: "persona" | "empresa"; name: string; idType: IdType | null; taxId: string | null; email: string | null; phone: string | null; address: string | null; birthDate: string | null; maritalStatus: MaritalStatus | null; notes: string | null };
  matter: { title: string; area: ImportArea; court: string | null; courtCaseNumber: string | null; opposingParty: string | null } | null;
};

const cell = (row: string[], i: number | undefined) => (i === undefined ? "" : (row[i] ?? "").trim());
const opt = (s: string, max: number) => (s ? s.slice(0, max) : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Revisa cada fila. `existingTaxIds` son las cédulas que ya tiene el despacho: esas filas no crean un
 * cliente nuevo (si traen expediente, se le añade al cliente que ya existe).
 */
export function buildPreview(rows: string[][], mapping: Mapping, existingTaxIds: Set<string>): PreviewRow[] {
  const seen = new Map<string, number>();
  return rows.map((row, idx) => {
    const line = idx + 2;
    const messages: string[] = [];
    const name = cell(row, mapping.name).replace(/\s+/g, " ").slice(0, 200);
    const rawId = cell(row, mapping.taxId);
    let idType: IdType | null = null;
    let taxId: string | null = null;
    let error = false;
    if (name.length < 2) {
      messages.push("Falta el nombre.");
      error = true;
    }
    if (!rawId) {
      messages.push("Falta la cédula o identificación.");
      error = true;
    } else {
      idType = guessIdType(rawId);
      if (!idType) {
        // Con letras (pasaporte) se acepta tal cual; solo números que no cuadran con ningún formato es un error.
        if (/[a-z]/i.test(rawId)) idType = "pasaporte";
        else {
          messages.push(`La identificación «${rawId}» no es una cédula física (9 dígitos), jurídica (10, empieza por 3) ni DIMEX (11-12).`);
          error = true;
        }
      }
      if (idType) {
        const v = validateId(idType, rawId);
        if (v.ok) taxId = v.value;
        else {
          messages.push(v.error);
          error = true;
        }
      }
    }
    const email = cell(row, mapping.email);
    if (email && !EMAIL.test(email)) messages.push(`El correo «${email}» no es válido: no se importará.`);
    const rawBirth = cell(row, mapping.birthDate);
    const birthDate = rawBirth ? parseDate(rawBirth) : null;
    if (rawBirth && !birthDate) messages.push(`La fecha de nacimiento «${rawBirth}» no se entiende (usa 15/03/1990): no se importará.`);
    const rawMarital = cell(row, mapping.maritalStatus);
    const maritalStatus = parseMarital(rawMarital);
    if (rawMarital && !maritalStatus) messages.push(`Estado civil «${rawMarital}» no reconocido: no se importará.`);
    const type: "persona" | "empresa" = idType === "cedula_juridica" ? "empresa" : "persona";

    const title = cell(row, mapping.matterTitle).slice(0, 200);
    const rawArea = cell(row, mapping.matterArea);
    const matter = title ? { title, area: parseArea(rawArea) ?? "otros", court: opt(cell(row, mapping.court), 200), courtCaseNumber: opt(cell(row, mapping.courtCaseNumber), 60), opposingParty: opt(cell(row, mapping.opposingParty), 200) } : null;

    let status: PreviewRow["status"] = error ? "error" : "nuevo";
    if (!error && taxId) {
      const prev = seen.get(taxId);
      if (existingTaxIds.has(taxId)) {
        status = "existe";
        messages.push(matter ? "El cliente ya existe: se le añadirá el expediente." : "El cliente ya existe: esta fila no cambia nada.");
      } else if (prev !== undefined) {
        status = "repetido";
        messages.push(matter ? `Mismo cliente que la fila ${prev}: se le añadirá el expediente.` : `Repite la fila ${prev}: se omitirá.`);
      } else seen.set(taxId, line);
    }
    return {
      line,
      status,
      messages,
      client: { type, name, idType: taxId ? idType : null, taxId, email: email && EMAIL.test(email) ? email.slice(0, 200) : null, phone: opt(cell(row, mapping.phone), 40), address: opt(cell(row, mapping.address), 500), birthDate: type === "persona" ? birthDate : null, maritalStatus: type === "persona" ? maritalStatus : null, notes: opt(cell(row, mapping.notes), 5000) },
      matter,
    };
  });
}

export function previewSummary(rows: PreviewRow[]) {
  return {
    newClients: rows.filter((r) => r.status === "nuevo").length,
    matters: rows.filter((r) => r.status !== "error" && r.matter).length,
    existing: rows.filter((r) => r.status === "existe").length,
    repeated: rows.filter((r) => r.status === "repetido").length,
    errors: rows.filter((r) => r.status === "error").length,
  };
}

export const MARITAL_LABELS = MARITAL_STATUS;
