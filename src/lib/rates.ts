/**
 * Tarifa por hora que se aplica al registrar horas. Orden de prioridad:
 *   1. la del expediente, si se cobra por horas y tiene tarifa propia;
 *   2. la pactada con el cliente;
 *   3. la de la persona que trabaja.
 */
export type RateSource = "expediente" | "cliente" | "abogado";
export type RateInput = {
  matterBillingType?: string | null;
  matterRateCents?: number | null;
  clientRateCents?: number | null;
  userRateCents: number;
};

export function pickHourlyRate(i: RateInput): { cents: number; source: RateSource } {
  if (i.matterBillingType === "por_horas" && i.matterRateCents && i.matterRateCents > 0) return { cents: i.matterRateCents, source: "expediente" };
  if (i.clientRateCents && i.clientRateCents > 0) return { cents: i.clientRateCents, source: "cliente" };
  return { cents: i.userRateCents, source: "abogado" };
}

/** La tarifa «de fuera» (expediente o cliente) que se muestra como predeterminada en el formulario de horas; null si ninguna aplica. */
export function overrideRate(i: Omit<RateInput, "userRateCents">): number | null {
  const r = pickHourlyRate({ ...i, userRateCents: 0 });
  return r.source === "abogado" ? null : r.cents;
}

export const RATE_SOURCE_LABEL: Record<RateSource, string> = {
  expediente: "de este expediente",
  cliente: "pactada con el cliente",
  abogado: "la de cada abogado",
};
