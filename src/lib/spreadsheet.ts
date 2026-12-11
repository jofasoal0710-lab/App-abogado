/**
 * Lector mínimo de hojas de cálculo para importar datos: primera hoja de un .xlsx (Excel moderno) o un
 * .csv. Devuelve una tabla de textos. Sin fórmulas ni formatos: solo los valores que se ven.
 */
import JSZip from "jszip";

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export type Sheet = { headers: string[]; rows: string[][] };

const XML_ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return XML_ENT[e.toLowerCase()] ?? _;
  });
}

/** Texto de todos los <t> de un trozo XML (celda o cadena compartida con formato). */
function textRuns(xml: string): string {
  let out = "";
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += unescapeXml(m[1] ?? "");
  return out;
}

/** «AB12» → índice de columna 27 (base 0). */
export function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Fecha de Excel (número de serie, sistema 1900) → «AAAA-MM-DD». */
export function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const ms = Math.round((serial - 25569) * 86_400_000);
  return new Date(ms).toISOString().slice(0, 10);
}

const DATE_FORMAT_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);

export async function readXlsx(data: Uint8Array): Promise<string[][]> {
  const zip = await JSZip.loadAsync(data);
  const read = async (p: string) => (await zip.file(p)?.async("string")) ?? null;
  const wb = await read("xl/workbook.xml");
  if (!wb) throw new Error("El archivo no es un Excel válido (.xlsx).");
  const firstSheet = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1] ?? /<sheet\b[^>]*\bid="([^"]+)"/.exec(wb)?.[1];
  const rels = (await read("xl/_rels/workbook.xml.rels")) ?? "";
  let target = "worksheets/sheet1.xml";
  if (firstSheet) {
    const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${firstSheet}"[^>]*\\bTarget="([^"]+)"`).exec(rels) ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${firstSheet}"`).exec(rels);
    if (rel) target = rel[1];
  }
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  const sheet = await read(sheetPath);
  if (!sheet) throw new Error("No se encontró la primera hoja del Excel.");

  const shared: string[] = [];
  const sst = await read("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textRuns(m[1]));

  // Estilos con formato de fecha (para mostrar 15/03/1990 en lugar de 32947).
  const dateStyles = new Set<number>();
  const styles = await read("xl/styles.xml");
  if (styles) {
    const custom = new Set<number>();
    for (const m of styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) if (/[dy]/i.test(m[2].replace(/"[^"]*"|\[[^\]]*\]/g, ""))) custom.add(Number(m[1]));
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
    let i = 0;
    for (const m of xfs.matchAll(/<xf\b([^>]*)\/?>/g)) {
      const id = Number(/numFmtId="(\d+)"/.exec(m[1])?.[1] ?? 0);
      if (DATE_FORMAT_IDS.has(id) || custom.has(id)) dateStyles.add(i);
      i++;
    }
  }

  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    if (rows.length > MAX_IMPORT_ROWS + 1) break;
    const rowNum = Number(/\br="(\d+)"/.exec(rm[1] ?? rm[3] ?? "")?.[1] ?? rows.length + 1);
    const row: string[] = [];
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = /\br="([A-Z]+)\d*"/i.exec(attrs)?.[1];
      const col = ref ? columnIndex(ref) : row.length;
      if (col > 200) continue;
      const t = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const s = Number(/\bs="(\d+)"/.exec(attrs)?.[1] ?? -1);
      const inner = cm[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let val = "";
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = textRuns(inner);
      else if (t === "b") val = v === "1" ? "Sí" : "No";
      else if (t === "str" || t === "e") val = unescapeXml(v ?? "");
      else if (v !== undefined) {
        const num = Number(v);
        val = dateStyles.has(s) ? (excelSerialToISO(num) ?? v) : Number.isInteger(num) ? String(num) : String(Math.round(num * 1e6) / 1e6);
      }
      while (row.length < col) row.push("");
      row[col] = val.trim();
    }
    while (rows.length < rowNum - 1) rows.push([]);
    rows.push(row);
  }
  return rows;
}

/** CSV con «,» o «;» (Excel en español guarda con «;»), comillas dobles y saltos de línea dentro de comillas. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length > MAX_IMPORT_ROWS + 1) break;
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

/** Lee el archivo y separa encabezados y filas (quita filas vacías). */
export async function readSpreadsheet(data: Uint8Array, filename: string): Promise<Sheet> {
  const ext = filename.toLowerCase().split(".").pop();
  let table: string[][];
  if (ext === "xlsx") table = await readXlsx(data);
  else if (ext === "csv" || ext === "txt") table = readCsv(new TextDecoder("utf-8").decode(data));
  else if (ext === "xls") throw new Error("Es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como «Libro de Excel (.xlsx)» o como CSV.");
  else throw new Error("Sube un archivo de Excel (.xlsx) o CSV.");
  const nonEmpty = table.filter((r) => r.some((c) => c && c.trim()));
  if (nonEmpty.length < 2) throw new Error("El archivo no tiene datos: hace falta una fila de títulos y al menos una fila de datos.");
  const width = Math.max(...nonEmpty.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => (nonEmpty[0][i] ?? "").trim() || `Columna ${i + 1}`);
  const rows = nonEmpty.slice(1, MAX_IMPORT_ROWS + 1).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").trim()));
  return { headers, rows };
}
