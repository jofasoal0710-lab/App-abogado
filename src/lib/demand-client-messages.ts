/** Machotes de mensaje para el cliente cuando nos notifican una demanda. Son borradores: la abogada los edita antes de enviarlos. */
import { PROCESSES, type DemandAnalysis } from "./demand-analysis";

export type ClientMessage = { key: string; title: string; text: string };

const dmy = (iso: string) => iso.split("-").reverse().join("/");

/** Documentos que suele hacer falta pedir, según la materia del proceso. */
const DOCS: Record<string, string[]> = {
  civil: ["Contrato o acuerdo firmado con la otra parte", "Facturas, recibos y comprobantes de pago", "Correos, mensajes o cartas intercambiados con la otra parte", "Cualquier resolución o notificación que le haya llegado del juzgado"],
  laboral: ["Contrato de trabajo y cartas (despido, renuncia, ascenso)", "Colillas o comprobantes de pago de salario y de la liquidación", "Constancias de la CCSS y de vacaciones, aguinaldo y horario", "Mensajes o correos con la otra parte"],
  familia: ["Cédulas de ambas partes y certificaciones de matrimonio y de nacimiento de los hijos", "Constancias de ingresos y comprobantes de gastos de los hijos", "Información de los bienes (certificaciones del Registro, vehículos, cuentas)", "Fecha y lugar desde que están separados"],
  mercantil: ["Contrato, letras de cambio o pagarés", "Estados de cuenta y comprobantes de pago", "Correos o mensajes con la otra parte", "Cualquier resolución o notificación del juzgado"],
};

export type MessageContext = {
  clientName: string;
  firmName: string;
  analysis: DemandAnalysis;
  /** Fecha límite si ya se añadió el plazo al control de plazos (AAAA-MM-DD). */
  deadlineISO?: string | null;
  /** El cuestionario por hecho está publicado en el portal. */
  questionnaireShared?: boolean;
};

export function clientMessages(c: MessageContext): ClientMessage[] {
  const a = c.analysis;
  const p = PROCESSES[a.process];
  const actor = a.plaintiffs.length ? a.plaintiffs.join(" y ") : "la parte actora";
  const sign = `\n\nQuedo atento/a a su respuesta.\nSaludos cordiales,\n${c.firmName}`;
  const where = [a.court ? `ante ${a.court}` : null, a.caseNumber ? `expediente judicial ${a.caseNumber}` : null].filter(Boolean).join(", ");
  const plazo = c.deadlineISO ? `El plazo vence el ${dmy(c.deadlineISO)}.` : `El plazo para contestar es de ${p.days} días hábiles (${p.ref}), contados desde que se le notificó.`;
  const out: ClientMessage[] = [
    {
      key: "aviso",
      title: "Aviso de la demanda y del plazo",
      text:
        `Estimado/a ${c.clientName}:\n\nLe informo que ${actor} presentó una demanda en su contra${where ? `, ${where}` : ""}. Se trata de un ${p.label.toLowerCase()}.\n\n${plazo} Es muy importante no dejar pasar ese plazo: si no se contesta a tiempo, el proceso puede seguir sin su versión.\n\nPor favor, cuénteme si recibió otros papeles del juzgado y la fecha exacta en que le entregaron la notificación.` +
        sign,
    },
    {
      key: "documentos",
      title: "Documentos que necesito",
      text: `Estimado/a ${c.clientName}:\n\nPara preparar la contestación de la demanda necesito que me envíe, en foto clara o PDF:\n\n${(DOCS[p.area] ?? DOCS.civil).map((d, i) => `${i + 1}. ${d}`).join("\n")}\n\nSi alguno no lo tiene, no se preocupe: dígame cuál falta y lo vemos.` + sign,
    },
    {
      key: "testigos",
      title: "Testigos y datos de contacto",
      text: `Estimado/a ${c.clientName}:\n\n¿Hay personas que presenciaron lo ocurrido y puedan declarar a su favor? De cada una necesito:\n\n1. Nombre completo y número de cédula\n2. Domicilio y teléfono\n3. Qué le consta, en pocas palabras, y sobre cuál de los hechos de la demanda\n\nPor favor, no les adelante lo que van a decir: basta con que me pase sus datos.` + sign,
    },
  ];
  if (c.questionnaireShared) {
    out.push({
      key: "cuestionario",
      title: "Invitación a responder las preguntas en el portal",
      text: `Estimado/a ${c.clientName}:\n\nEn su portal del despacho dejé una lista con cada hecho de la demanda. Para cada uno, indique si es cierto, falso o parcialmente cierto, y agregue una explicación breve si la tiene. Con sus respuestas preparo la contestación.\n\nEs importante que responda con sinceridad: lo que usted diga me ayuda a defenderlo mejor.` + sign,
    });
  }
  return out;
}

/** Enlace de WhatsApp con el texto ya escrito (el número en formato internacional sin signos). null si no hay un teléfono utilizable. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  // Costa Rica: 8 dígitos locales → prefijo 506; ya con 506 (11 dígitos) se usa tal cual.
  const full = d.length === 8 ? `506${d}` : d.length >= 10 && d.length <= 13 ? d : null;
  return full ? `https://wa.me/${full}?text=${encodeURIComponent(text)}` : null;
}
