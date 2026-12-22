import "server-only";
import { can } from "./permissions";
import { closingChecks, closingWarnings, type ClosingCheck } from "./matter-closing";
import { BILLING_CHECKS, loadClosingFacts } from "./matter-closing-db";

/** Lo que quedaría pendiente al cerrar o archivar este expediente (solo lo que la persona puede ver). */
export async function closingBlockersFor(user: { permissions: readonly string[] }, matterId: number): Promise<ClosingCheck[]> {
  const facts = await loadClosingFacts(matterId);
  const seesBilling = can(user, "facturacion.ver");
  return closingWarnings(closingChecks(facts)).filter((c) => seesBilling || !BILLING_CHECKS.has(c.key));
}
