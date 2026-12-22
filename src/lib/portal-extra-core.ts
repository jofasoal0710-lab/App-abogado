/** Mensajes del cliente y avisos de pago desde el portal: reglas puras (sin base de datos). */

export const MESSAGE_MAX = 2000;
export const MESSAGES_PER_DAY = 20;
export const NOTICES_PER_DAY = 10;

/** El texto de un mensaje: sin caracteres de control ni espacios de más; null si queda vacío o demasiado largo. */
export function cleanMessage(raw: string): string | null {
  const t = raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t.length >= 1 && t.length <= MESSAGE_MAX ? t : null;
}

/** El comprobante del pago (número de SINPE o de transferencia): 4 a 40 caracteres visibles, sin marcado. */
export function cleanReference(raw: string): string | null {
  const t = raw.replace(/[<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return t.length >= 4 && t.length <= 40 ? t : null;
}

/** Instrucciones de pago que se muestran al cliente; vacío si el despacho no configuró ninguna. */
export function paymentInstructions(c: { sinpe: string; iban: string }): string[] {
  const out: string[] = [];
  if (c.sinpe.trim()) out.push(`SINPE Móvil: ${c.sinpe.trim()}`);
  if (c.iban.trim()) out.push(`Transferencia (IBAN): ${c.iban.trim()}`);
  return out;
}

/** Cuántos mensajes del cliente quedan sin leer, para el contador. */
export const unreadLabel = (n: number) => (n === 1 ? "1 mensaje sin leer" : `${n} mensajes sin leer`);
