/**
 * Presupuesto de honorarios de un expediente: se compara con el valor del trabajo registrado
 * (horas facturables × su tarifa). Avisa al llegar al 80 % y al pasarse.
 */
export const WARN_PERCENT = 80;
export type BudgetLevel = "sin" | "ok" | "aviso" | "excedido";

export type BudgetStatus = { level: BudgetLevel; percent: number; remainingCents: number; consumedCents: number; budgetCents: number | null };

export function budgetStatus(consumedCents: number, budgetCents: number | null | undefined): BudgetStatus {
  const consumed = Math.max(0, Math.round(Number.isFinite(consumedCents) ? consumedCents : 0));
  if (!budgetCents || budgetCents <= 0) return { level: "sin", percent: 0, remainingCents: 0, consumedCents: consumed, budgetCents: null };
  const percent = Math.floor((consumed * 100) / budgetCents);
  const level: BudgetLevel = consumed > budgetCents ? "excedido" : percent >= WARN_PERCENT ? "aviso" : "ok";
  return { level, percent, remainingCents: budgetCents - consumed, consumedCents: consumed, budgetCents };
}

export const BUDGET_LABEL: Record<BudgetLevel, string> = {
  sin: "Sin presupuesto",
  ok: "Dentro del presupuesto",
  aviso: "Cerca del tope",
  excedido: "Presupuesto superado",
};
