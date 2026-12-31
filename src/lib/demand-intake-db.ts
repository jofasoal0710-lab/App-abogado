/** Demandas recibidas desde afuera: busca en la base si las partes ya son clientes y si ya hay un expediente con ese número judicial. */
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { clients, matters } from "@/db/schema";
import { clientAccessSql, matterAccessSql } from "@/lib/access";
import type { AccessUser } from "@/lib/access-rules";
import { isLikelySameName, normalizeCaseNumber, parseIdentification, type IntakeParty } from "@/lib/demand-intake";

export type ClientMatch = { id: number; name: string; taxId: string | null };
export type PartyMatch = {
  party: IntakeParty;
  /** Identificación leída y válida (null si no se encontró o no es una cédula válida). */
  ident: { idType: string; value: string } | null;
  /** Cliente con esa misma identificación que la persona puede ver. */
  exact: ClientMatch | null;
  /** Hay un cliente con esa identificación, pero la persona no tiene acceso a su ficha. */
  hiddenExact: boolean;
  /** Clientes visibles con nombre parecido (para elegir uno si no hay coincidencia exacta). */
  similar: ClientMatch[];
};
export type MatterMatch = { id: number; number: string; title: string; clientName: string; courtCaseNumber: string | null };

const LIMIT = 6000;

export async function matchParties(user: AccessUser, parties: IntakeParty[]): Promise<PartyMatch[]> {
  const visible = await db
    .select({ id: clients.id, name: clients.name, taxId: clients.taxId })
    .from(clients)
    .where(clientAccessSql(user, clients.id))
    .limit(LIMIT);
  const all = await db.select({ id: clients.id, taxId: clients.taxId }).from(clients).where(isNotNull(clients.taxId)).limit(LIMIT * 4);
  const visibleIds = new Set(visible.map((c) => c.id));
  return parties.map((party) => {
    const ident = parseIdentification(party.idRaw);
    const exact = ident ? (visible.find((c) => c.taxId === ident.value) ?? null) : null;
    const hiddenExact = !!ident && !exact && all.some((c) => c.taxId === ident.value && !visibleIds.has(c.id));
    const similar = visible.filter((c) => c.id !== exact?.id && isLikelySameName(party.name, c.name)).slice(0, 4);
    return { party, ident, exact, hiddenExact, similar };
  });
}

/** Expedientes que la persona ve y que ya tienen ese número de expediente judicial. */
export async function matchMatters(user: AccessUser, caseNumber: string | null): Promise<MatterMatch[]> {
  const wanted = normalizeCaseNumber(caseNumber);
  if (!wanted) return [];
  const rows = await db
    .select({ id: matters.id, number: matters.number, title: matters.title, courtCaseNumber: matters.courtCaseNumber, clientName: clients.name })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .where(and(isNotNull(matters.courtCaseNumber), matterAccessSql(user, matters.id)))
    .limit(LIMIT);
  return rows.filter((r) => normalizeCaseNumber(r.courtCaseNumber) === wanted).map(({ id, number, title, clientName, courtCaseNumber }) => ({ id, number, title, clientName, courtCaseNumber }));
}
