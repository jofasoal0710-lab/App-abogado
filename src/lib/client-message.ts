/**
 * «Mensaje al cliente»: texto breve y en lenguaje sencillo con el estado del caso, listo para copiar en
 * WhatsApp o en un correo. Solo lleva lo que el cliente puede saber: nada de notas internas ni plazos del
 * despacho; las audiencias sí, porque suele tener que asistir.
 */
export type ClientMessageInput = {
  clientName: string;
  matterNumber: string;
  matterTitle: string;
  statusLabel: string;
  nextHearing?: { when: string; place?: string | null; mode?: string | null } | null;
  portalShared: boolean;
  firmName: string;
  senderName: string;
};

export function firstName(full: string): string {
  const t = full.trim();
  // Una persona jurídica se nombra completa («Inversiones Montaña Azul S.A.»), nunca por su primera palabra.
  const company =
    /(^|\s)(s\.?\s?a\.?|s\.?\s?r\.?\s?l\.?|ltda\.?|limitada|sociedad|asociaci[oó]n|fundaci[oó]n|cooperativa|corporaci[oó]n|inversiones|compa[nñ][ií]a|grupo|empresa|distribuidora|comercializadora|condominio|municipalidad)(\s|$|,)/i;
  if (company.test(t)) return t;
  return t.split(/\s+/)[0] ?? "";
}

export function buildClientMessage(i: ClientMessageInput): string {
  const lines = [
    `Hola, ${firstName(i.clientName)}:`,
    "",
    `Le escribo para contarle cómo va su caso «${i.matterTitle}» (expediente ${i.matterNumber}).`,
    `Estado actual: ${i.statusLabel.toLowerCase()}.`,
  ];
  if (i.nextHearing) {
    const extra = [i.nextHearing.mode, i.nextHearing.place].filter(Boolean).join(", ");
    lines.push(`Próxima audiencia: ${i.nextHearing.when}${extra ? ` (${extra})` : ""}. Le confirmaremos los detalles unos días antes.`);
  } else {
    lines.push("Por ahora no hay audiencias programadas.");
  }
  if (i.portalShared) lines.push("Puede ver el estado y los documentos compartidos en su portal de cliente, con el enlace que le enviamos.");
  lines.push("", "Si tiene alguna duda, con gusto le ayudamos.", "", `Saludos,\n${i.senderName}\n${i.firmName}`);
  return lines.join("\n");
}

/** Enlace de WhatsApp con el texto; el teléfono se normaliza (8 dígitos de Costa Rica → +506). */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 8) digits = `506${digits}`;
  const base = digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

/**
 * Recordatorio de audiencia para el cliente (el día antes): hora, lugar o enlace, y qué llevar.
 * Sin datos internos del caso.
 */
export function buildHearingReminder(i: { clientName: string; hearing: string; when: string; place?: string | null; mode?: string | null; meetingUrl?: string | null; bring?: string[]; firmName: string; senderName: string }): string {
  const lines = [`Hola, ${firstName(i.clientName)}:`, "", `Le recordamos su ${i.hearing.toLowerCase()}: ${i.when}.`];
  if (i.meetingUrl) lines.push(`Es virtual. Enlace para conectarse: ${i.meetingUrl}`, "Le sugerimos conectarse 10 minutos antes, con buena señal y en un lugar tranquilo.");
  else if (i.place) lines.push(`Lugar: ${i.place}.`, "Le sugerimos llegar 20 minutos antes.");
  const bring = (i.bring ?? []).filter(Boolean);
  lines.push("", "Por favor, lleve:", "• Su cédula de identidad vigente", ...bring.map((b) => `• ${b}`));
  lines.push("", "Si no puede asistir o tiene dudas, avísenos lo antes posible.", "", `Saludos,\n${i.senderName}\n${i.firmName}`);
  return lines.join("\n");
}
