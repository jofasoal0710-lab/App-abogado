import { roundingStep } from "./timer";

const GENERIC = /^(?:despacho|bufete|firma|estudio|oficina|consultorio)(?:\s+(?:jur[ií]dico|legal|de\s+abogados?|de))*\s+/i;

/**
 * Nombre corto del despacho para pantallas estrechas: quita la palabra genérica inicial («Despacho», «Bufete»…)
 * y, si sigue siendo largo, se queda con lo que va después de la primera palabra cuando hay apellidos con «&» o «y».
 * «Despacho Ejemplo Solano & Quesada» → «Solano & Quesada»; «Bufete Mora» → «Mora».
 */
export function shortFirmName(name: string): string {
  const full = name.trim().replace(/\s+/g, " ");
  const base = full.replace(GENERIC, "") || full;
  if (base.length <= 18) return base;
  const words = base.split(" ");
  const amp = words.findIndex((w) => w === "&" || w.toLowerCase() === "y");
  if (amp > 1) return words.slice(amp - 1).join(" ");
  return base;
}

export const config = {
  currency: process.env.CURRENCY || "CRC",
  /** IVA general de Costa Rica: 13 %. */
  defaultTaxRate: Number(process.env.DEFAULT_TAX_RATE ?? 13),
  /** Retención por defecto (solo se propone a clientes de tipo «empresa»). 0 = desactivada (por defecto en Costa Rica). */
  defaultWithholdingRate: Number(process.env.DEFAULT_WITHHOLDING_RATE ?? 0),
  firmName: process.env.FIRM_NAME ?? "Bufete",
  /** Nombre corto para la barra superior del móvil (si no se indica, se deduce del nombre completo). */
  firmShortName: process.env.FIRM_SHORT_NAME || shortFirmName(process.env.FIRM_NAME ?? "Bufete"),
  firmTaxId: process.env.FIRM_TAX_ID ?? "",
  firmAddress: process.env.FIRM_ADDRESS ?? "",
  /** Cómo paga el cliente: número de SINPE Móvil y cuenta IBAN del despacho (se muestran en el portal junto a cada factura pendiente). */
  firmSinpe: process.env.FIRM_SINPE ?? "",
  firmIban: process.env.FIRM_IBAN ?? "",
  uploadDir: process.env.UPLOAD_DIR ?? "./storage",
  maxUploadBytes: 25 * 1024 * 1024,
  locale: process.env.APP_LOCALE || "es-CR",
  /** Tramo de redondeo del cronómetro, en minutos (6 = décimas de hora). */
  timerRoundMinutes: roundingStep(process.env.TIMER_ROUND_MINUTES),
} as const;
