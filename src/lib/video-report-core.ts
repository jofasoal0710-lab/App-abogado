import type { PdfBlock, SimplePdfInput } from "./simple-pdf";
import { commentContext, type CommentRow } from "./video-comments-core";

/** Lo que lleva el resumen de una cita en video para el cliente (sin notas internas ni datos de otros expedientes). */
export type RoomReportData = {
  firmName: string;
  firmLines: string[];
  title: string;
  matterNumber: string;
  matterTitle: string;
  lawyer: string;
  guest: string | null;
  startedAt: Date;
  minutes: number;
  recorded: boolean;
  shown: string[];
  comments: CommentRow[];
  summary: string;
  locale?: string;
};

const MAX_SUMMARY_LINES = 60;

/** Construye el PDF (cabecera y bloques) del resumen de la cita. Puro: se prueba sin base de datos. */
export function roomReportInput(d: RoomReportData): SimplePdfInput {
  const loc = d.locale ?? "es-CR";
  const when = d.startedAt.toLocaleString(loc, { dateStyle: "full", timeStyle: "short" }).replace(/\.$/, "");
  const time = (x: Date) => x.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" });
  const blocks: PdfBlock[] = [
    { kind: "heading", text: "Datos de la cita" },
    { kind: "paragraph", text: `Asunto: ${d.title}` },
    { kind: "paragraph", text: `Expediente: ${d.matterNumber} · ${d.matterTitle}` },
    { kind: "paragraph", text: `Fecha: ${when}. Duración: ${d.minutes} ${d.minutes === 1 ? "minuto" : "minutos"}.` },
    { kind: "paragraph", text: `Participaron: ${d.lawyer}${d.guest ? ` y ${d.guest}` : ""}.` },
    { kind: "paragraph", text: d.recorded ? "La cita se grabó con el consentimiento del cliente." : "La cita no se grabó." },
    { kind: "spacer" },
  ];
  const summaryLines = d.summary.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, MAX_SUMMARY_LINES);
  if (summaryLines.length) {
    blocks.push({ kind: "heading", text: "Resumen" });
    for (const l of summaryLines) blocks.push({ kind: "paragraph", text: l });
    blocks.push({ kind: "spacer" });
  }
  if (d.shown.length) {
    blocks.push({ kind: "heading", text: "Lo que se le mostró" });
    for (const l of d.shown) blocks.push({ kind: "paragraph", text: `- ${l}` });
    blocks.push({ kind: "spacer" });
  }
  if (d.comments.length) {
    blocks.push({ kind: "heading", text: "Sus comentarios durante la cita" });
    blocks.push({
      kind: "table",
      columns: [
        { label: "Hora", width: 60 },
        { label: "Sobre", width: 170 },
        { label: "Comentario", width: 265 },
      ],
      rows: d.comments.map((c) => [time(new Date(c.at)), commentContext(c), c.body]),
    });
  }
  return { title: "Resumen de la cita en video", header: [d.firmName, ...d.firmLines], blocks, footer: "Documento generado por la aplicación del despacho. Es un resumen informativo y no sustituye la asesoría legal." };
}

/** Nombre de archivo seguro: «resumen-cita-EXP-2026-0001-2026-12-22.pdf». */
export function roomReportFilename(matterNumber: string, d: Date): string {
  const safe = matterNumber.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "expediente";
  return `resumen-cita-${safe}-${d.toISOString().slice(0, 10)}.pdf`;
}
