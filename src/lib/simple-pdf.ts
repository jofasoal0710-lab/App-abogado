/**
 * PDF sencillo de texto y tablas (estado de cuenta, línea de tiempo del expediente).
 * Usa pdf-lib con las fuentes estándar; el texto pasa por safeText para no romper con caracteres fuera de WinAnsi.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { safeText, wrapText } from "./pdf-text";

const A4: [number, number] = [595.28, 841.89];
const M = 48;
const INK = rgb(0.12, 0.14, 0.19);
const GRAY = rgb(0.4, 0.43, 0.5);
const LINE = rgb(0.82, 0.85, 0.9);

export type PdfColumn = { label: string; width: number; align?: "left" | "right" };
export type PdfBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string; muted?: boolean }
  | { kind: "table"; columns: PdfColumn[]; rows: string[][]; totalRow?: string[] }
  | { kind: "spacer" };

export type SimplePdfInput = { title: string; header: string[]; blocks: PdfBlock[]; footer?: string };

/** Para que «₡» y los espacios finos de Intl salgan bien con Helvetica. */
export const pdfMoney = (s: string) => s.replace(/[  ]/g, " ").replace(/₡/g, "¢");

export async function buildSimplePdf(input: SimplePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(input.title);
  doc.setProducer("Gestión del bufete");
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - M;
  const usable = A4[0] - 2 * M;

  const draw = (s: string, x: number, size: number, font: PDFFont = regular, color = INK, right = false) => {
    // Una sola línea: los saltos (p. ej. en celdas o detalles de la línea de tiempo) pasan a espacios.
    const clean = safeText(font, s.replace(/\s*[\r\n]+\s*/g, " "));
    const w = font.widthOfTextAtSize(clean, size);
    page.drawText(clean, { x: right ? x - w : x, y, size, font, color });
  };
  const ensure = (needed: number) => {
    if (y - needed >= M + 30) return false;
    page = doc.addPage(A4);
    y = A4[1] - M;
    return true;
  };
  const rule = () => page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.6, color: LINE });

  // Cabecera
  for (const [i, h] of input.header.entries()) {
    draw(h, M, i === 0 ? 14 : 9, i === 0 ? bold : regular, i === 0 ? INK : GRAY);
    y -= i === 0 ? 16 : 12;
  }
  y -= 6;
  draw(input.title, M, 16, bold);
  y -= 10;
  rule();
  y -= 18;

  const cell = (font: PDFFont, s: string, width: number, size: number) => {
    // Recorta para que quepa en la columna.
    let t = safeText(font, s.replace(/\s*[\r\n]+\s*/g, " "));
    while (t.length > 1 && font.widthOfTextAtSize(t, size) > width - 6) t = t.slice(0, -2) + "…";
    return t;
  };
  const row = (cols: PdfColumn[], values: string[], font: PDFFont, size: number, color = INK) => {
    let x = M;
    cols.forEach((c, i) => {
      const t = cell(font, values[i] ?? "", c.width, size);
      draw(t, c.align === "right" ? x + c.width - 4 : x, size, font, color, c.align === "right");
      x += c.width;
    });
  };

  for (const b of input.blocks) {
    if (b.kind === "spacer") {
      y -= 10;
    } else if (b.kind === "heading") {
      ensure(40);
      y -= 4;
      draw(b.text, M, 11, bold);
      y -= 16;
    } else if (b.kind === "paragraph") {
      for (const ln of wrapText(safeText(regular, b.text), regular, 9.5, usable)) {
        ensure(14);
        draw(ln, M, 9.5, regular, b.muted ? GRAY : INK);
        y -= 13;
      }
      y -= 3;
    } else {
      ensure(40);
      row(b.columns, b.columns.map((c) => c.label.toUpperCase()), bold, 7.5, GRAY);
      y -= 6;
      rule();
      y -= 12;
      for (const r of b.rows) {
        if (ensure(16)) {
          row(b.columns, b.columns.map((c) => c.label.toUpperCase()), bold, 7.5, GRAY);
          y -= 18;
        }
        row(b.columns, r, regular, 9);
        y -= 14;
      }
      if (b.totalRow) {
        ensure(20);
        rule();
        y -= 13;
        row(b.columns, b.totalRow, bold, 9.5);
        y -= 16;
      }
      y -= 6;
    }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `${input.footer ? `${input.footer} · ` : ""}Página ${i + 1} de ${pages.length}`;
    const t = safeText(regular, label.replace(/\s*[\r\n]+\s*/g, " "));
    p.drawText(t, { x: A4[0] - M - regular.widthOfTextAtSize(t, 8), y: M - 20, size: 8, font: regular, color: GRAY });
  });
  return doc.save();
}
