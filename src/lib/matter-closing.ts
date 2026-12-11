/**
 * Cierre de un expediente: lista de control y carta de cierre.
 * Lógica pura (sin base de datos) para poder probarla; los datos los carga matter-closing-db.ts.
 */
import { formatMoney } from "./money";
import { firstName } from "./client-message";

export type ClosingFacts = {
  /** Plazos, audiencias y tareas sin completar (de hoy en adelante). */
  pendingEvents: number;
  /** Los que ya vencieron sin completarse. */
  overdueEvents: number;
  /** Horas facturables sin facturar. */
  unbilledMinutes: number;
  unbilledCents: number;
  /** Facturas emitidas con saldo pendiente. */
  openInvoices: { number: string | null; outstandingCents: number }[];
  /** Borradores de factura sin emitir. */
  draftInvoices: number;
  /** Dinero del cliente que sigue en custodia del despacho. */
  fundBalanceCents: number;
  /** Pedidos de documentos al cliente sin cerrar. */
  openRequests: number;
};

export type ClosingCheck = {
  key: "plazos" | "horas" | "facturas" | "borradores" | "fondos" | "pedidos";
  ok: boolean;
  title: string;
  detail: string;
  /** Pestaña del expediente donde se resuelve. */
  tab: string;
  linkLabel: string;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function closingChecks(f: ClosingFacts): ClosingCheck[] {
  const pending = f.pendingEvents + f.overdueEvents;
  const outstanding = f.openInvoices.reduce((s, i) => s + i.outstandingCents, 0);
  return [
    {
      key: "plazos",
      ok: pending === 0,
      title: "Plazos, audiencias y tareas",
      detail:
        pending === 0
          ? "No queda nada pendiente en la agenda."
          : `${plural(pending, "pendiente", "pendientes")}${f.overdueEvents > 0 ? `, ${plural(f.overdueEvents, "ya vencido", "ya vencidos")}` : ""}. Márcalos como hechos o bórralos.`,
      tab: "agenda",
      linkLabel: "Ver agenda",
    },
    {
      key: "horas",
      ok: f.unbilledMinutes === 0,
      title: "Horas sin facturar",
      detail:
        f.unbilledMinutes === 0
          ? "Todas las horas facturables están facturadas."
          : `${hoursLabel(f.unbilledMinutes)} facturables sin facturar (${formatMoney(f.unbilledCents)}).`,
      tab: "horas",
      linkLabel: "Facturar lo pendiente",
    },
    {
      key: "facturas",
      ok: f.openInvoices.length === 0,
      title: "Facturas sin cobrar",
      detail:
        f.openInvoices.length === 0
          ? "No hay saldo pendiente de cobro."
          : `${plural(f.openInvoices.length, "factura", "facturas")} con saldo: ${formatMoney(outstanding)} por cobrar.`,
      tab: "facturas",
      linkLabel: "Ver facturas",
    },
    {
      key: "borradores",
      ok: f.draftInvoices === 0,
      title: "Facturas en borrador",
      detail:
        f.draftInvoices === 0
          ? "No hay borradores sin emitir."
          : `${plural(f.draftInvoices, "borrador", "borradores")} sin emitir. Emítelos o bórralos.`,
      tab: "facturas",
      linkLabel: "Ver facturas",
    },
    {
      key: "fondos",
      ok: f.fundBalanceCents === 0,
      title: "Fondos del cliente",
      detail:
        f.fundBalanceCents === 0
          ? "No queda dinero del cliente en custodia."
          : f.fundBalanceCents > 0
            ? `Quedan ${formatMoney(f.fundBalanceCents)} del cliente en custodia. Devuélvelos o aplícalos antes de cerrar.`
            : `El saldo de fondos es negativo (${formatMoney(f.fundBalanceCents)}): el despacho adelantó gastos que el cliente no ha cubierto.`,
      tab: "cobro",
      linkLabel: "Ver fondos",
    },
    {
      key: "pedidos",
      ok: f.openRequests === 0,
      title: "Pedidos de documentos al cliente",
      detail:
        f.openRequests === 0
          ? "No hay pedidos de documentos abiertos."
          : `${plural(f.openRequests, "pedido abierto", "pedidos abiertos")} en el portal del cliente. Se pueden cerrar al cerrar el expediente.`,
      tab: "documentos",
      linkLabel: "Ver documentos",
    },
  ];
}

export function closingWarnings(checks: ClosingCheck[]): ClosingCheck[] {
  return checks.filter((c) => !c.ok);
}

export type ClosingLetterInput = {
  clientName: string;
  matterTitle: string;
  matterNumber: string;
  firmName: string;
  senderName: string;
  /** Fecha ya formateada («11/12/2026»). */
  date: string;
  /** Resultado del caso en palabras del abogado (opcional). */
  outcome?: string | null;
  fundBalanceCents: number;
  outstandingCents: number;
  /** Lugar (ciudad) para el encabezado. */
  place?: string | null;
};

/** Carta al cliente comunicando el cierre del expediente. Texto plano, lista para copiar o imprimir. */
export function buildClosingLetter(i: ClosingLetterInput): string {
  const lines: string[] = [];
  lines.push(`${i.place ? `${i.place}, ` : ""}${i.date}`);
  lines.push("");
  lines.push(`Estimado(a) ${i.clientName}:`);
  lines.push("");
  lines.push(
    `Le informamos que el despacho da por concluido el expediente ${i.matterNumber}, «${i.matterTitle}», que llevamos en su nombre.`,
  );
  const outcome = i.outcome?.trim();
  if (outcome) {
    lines.push("");
    lines.push(`Resultado: ${outcome}`);
  }
  lines.push("");
  if (i.outstandingCents > 0) {
    lines.push(
      `Queda un saldo pendiente de ${formatMoney(i.outstandingCents)} por honorarios y gastos. Le agradeceremos cancelarlo a la mayor brevedad; con gusto le enviamos el estado de cuenta.`,
    );
  } else {
    lines.push("No queda ningún saldo pendiente de pago con el despacho.");
  }
  if (i.fundBalanceCents > 0) {
    lines.push(
      `Conservamos ${formatMoney(i.fundBalanceCents)} de su propiedad, que le devolveremos según nos indique.`,
    );
  }
  lines.push("");
  lines.push(
    "Conservaremos el expediente archivado y a su disposición. Si necesita copia de algún documento, o si surge cualquier asunto relacionado, no dude en contactarnos.",
  );
  lines.push("");
  lines.push(`Agradecemos la confianza depositada en nosotros, ${firstName(i.clientName)}.`);
  lines.push("");
  lines.push("Atentamente,");
  lines.push("");
  lines.push(i.senderName);
  lines.push(i.firmName);
  return lines.join("\n");
}
