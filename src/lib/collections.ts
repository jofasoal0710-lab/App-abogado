/**
 * Avisos de cobro: antigüedad del saldo y mensajes en tres tonos. Lógica pura.
 */
import { formatMoney } from "./money";
import { formatDate } from "./dates";
import { firstName } from "./client-message";

export type AgingBucket = "al_dia" | "1_30" | "31_60" | "61_90" | "90_mas";

export const AGING_LABELS: Record<AgingBucket, string> = {
  al_dia: "Sin vencer",
  "1_30": "1 a 30 días",
  "31_60": "31 a 60 días",
  "61_90": "61 a 90 días",
  "90_mas": "Más de 90 días",
};

export const AGING_ORDER: AgingBucket[] = ["al_dia", "1_30", "31_60", "61_90", "90_mas"];

/** Días de atraso entre la fecha de vencimiento y hoy (ambas YYYY-MM-DD). 0 o negativo = sin vencer. */
export function daysOverdue(dueDate: string | null, today: string): number {
  if (!dueDate) return 0;
  const a = Date.UTC(+dueDate.slice(0, 4), +dueDate.slice(5, 7) - 1, +dueDate.slice(8, 10));
  const b = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function agingBucket(days: number): AgingBucket {
  if (days <= 0) return "al_dia";
  if (days <= 30) return "1_30";
  if (days <= 60) return "31_60";
  if (days <= 90) return "61_90";
  return "90_mas";
}

export type CollectionTone = "amable" | "firme" | "ultimo";

export const TONE_LABELS: Record<CollectionTone, string> = {
  amable: "Amable",
  firme: "Firme",
  ultimo: "Último aviso",
};

/** Tono sugerido según el atraso mayor. */
export function suggestedTone(maxDaysOverdue: number): CollectionTone {
  if (maxDaysOverdue > 60) return "ultimo";
  if (maxDaysOverdue > 30) return "firme";
  return "amable";
}

export type CollectionInvoice = { number: string | null; dueDate: string | null; outstandingCents: number };

export type CollectionMessageInput = {
  tone: CollectionTone;
  clientName: string;
  invoices: CollectionInvoice[];
  firmName: string;
  senderName: string;
};

export function invoiceLine(i: CollectionInvoice): string {
  const due = i.dueDate ? `, vencida el ${formatDate(i.dueDate)}` : "";
  return `• Factura ${i.number ?? "sin número"}: ${formatMoney(i.outstandingCents)}${due}`;
}

/** Los campos de una plantilla de cobro, listos para llenar. */
export function collectionVars(i: Omit<CollectionMessageInput, "tone">): Record<string, string> {
  const total = i.invoices.reduce((s, x) => s + x.outstandingCents, 0);
  const one = i.invoices.length === 1;
  return {
    nombre: firstName(i.clientName),
    nombre_completo: i.clientName,
    frase_facturas: one ? "una factura pendiente" : "facturas pendientes",
    facturas_ref: one ? "la siguiente factura" : "las siguientes facturas",
    facturas: i.invoices.map(invoiceLine).join("\n"),
    total: formatMoney(total),
    despacho: i.firmName,
    abogada: i.senderName,
  };
}

export function buildCollectionMessage(i: CollectionMessageInput): string {
  const total = i.invoices.reduce((s, x) => s + x.outstandingCents, 0);
  const name = firstName(i.clientName);
  const list = i.invoices.map(invoiceLine).join("\n");
  const one = i.invoices.length === 1;
  const sign = `\n\n${i.senderName}\n${i.firmName}`;
  if (i.tone === "amable") {
    return (
      `Hola ${name}, ¿cómo está? Le escribimos de ${i.firmName} para recordarle, con cariño, que ${one ? "tiene una factura pendiente" : "tiene facturas pendientes"}:\n\n${list}\n\nTotal: ${formatMoney(total)}.\n\n` +
      `Si ya realizó el pago, por favor envíenos el comprobante y disculpe la molestia. Cualquier consulta, con gusto le atendemos.` +
      sign
    );
  }
  if (i.tone === "firme") {
    return (
      `Estimado(a) ${i.clientName}:\n\nA la fecha no hemos recibido el pago de ${one ? "la siguiente factura" : "las siguientes facturas"}:\n\n${list}\n\nTotal adeudado: ${formatMoney(total)}.\n\n` +
      `Le solicitamos cancelar el saldo en los próximos 8 días naturales o comunicarse con nosotros para acordar un plan de pago. Si ya pagó, envíenos el comprobante.` +
      sign
    );
  }
  return (
    `Estimado(a) ${i.clientName}:\n\nÚLTIMO AVISO DE COBRO. Pese a nuestros recordatorios anteriores, sigue pendiente:\n\n${list}\n\nTotal adeudado: ${formatMoney(total)}.\n\n` +
    `Si el saldo no se cancela o no recibimos una propuesta de pago en los próximos 5 días hábiles, el despacho se verá obligado a valorar las acciones de cobro que correspondan. Preferimos resolverlo de común acuerdo; quedamos atentos.` +
    sign
  );
}

export type ClientDebt = {
  clientId: number;
  clientName: string;
  phone: string | null;
  email: string | null;
  invoices: (CollectionInvoice & { id: number; daysOverdue: number })[];
  totalCents: number;
  overdueCents: number;
  maxDaysOverdue: number;
};

/** Suma por tramo de antigüedad. */
export function agingTotals(debts: ClientDebt[]): Record<AgingBucket, number> {
  const t: Record<AgingBucket, number> = { al_dia: 0, "1_30": 0, "31_60": 0, "61_90": 0, "90_mas": 0 };
  for (const d of debts) for (const i of d.invoices) t[agingBucket(i.daysOverdue)] += i.outstandingCents;
  return t;
}
