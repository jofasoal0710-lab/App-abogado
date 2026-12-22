import "server-only";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, matters } from "@/db/schema";
import { matterAccessSql } from "./access";
import type { AccessUser } from "./access-rules";
import { namesMatch, restrictedConflictText, textMentionsId, type Conflict } from "./conflicts-core";

/**
 * Busca coincidencias entre las partes contrarias de los expedientes y los clientes del despacho.
 *  - «as: client»: este cliente (nombre y cédula) ¿aparece como parte contraria en algún expediente?
 *  - «as: opposing»: esta parte contraria ¿es cliente del despacho?
 * Los expedientes que la persona no puede ver se cuentan, pero no se detallan.
 */
export async function findConflicts(
  user: AccessUser,
  q: { as: "client"; name: string; taxId?: string | null; excludeClientId?: number } | { as: "opposing"; opposingParty: string; excludeMatterId?: number; ownClientId?: number },
): Promise<Conflict[]> {
  const out: Conflict[] = [];
  if (q.as === "client") {
    const rows = await db
      .select({ id: matters.id, number: matters.number, opposing: matters.opposingParty, clientId: matters.clientId, clientName: clients.name, visible: sql<boolean>`(${matterAccessSql(user, matters.id)})` })
      .from(matters)
      .innerJoin(clients, eq(clients.id, matters.clientId))
      .where(and(isNotNull(matters.opposingParty), q.excludeClientId ? ne(matters.clientId, q.excludeClientId) : undefined))
      .limit(5000);
    let hidden = 0;
    for (const r of rows) {
      if (!(namesMatch(r.opposing, q.name) || textMentionsId(r.opposing, q.taxId))) continue;
      if (!r.visible) {
        hidden++;
        continue;
      }
      out.push({ kind: "contraparte_es_cliente", text: `Esta persona aparece como parte contraria en ${r.number}, un caso de ${r.clientName} (contraparte escrita: «${r.opposing}»).`, href: `/expedientes/${r.id}`, restricted: false });
    }
    if (hidden) out.push({ kind: "contraparte_es_cliente", text: restrictedConflictText(hidden), href: null, restricted: true });
  } else {
    const rows = await db
      .select({ id: clients.id, name: clients.name, taxId: clients.taxId })
      .from(clients)
      .where(q.ownClientId ? ne(clients.id, q.ownClientId) : undefined)
      .limit(5000);
    for (const c of rows) {
      if (namesMatch(c.name, q.opposingParty) || textMentionsId(q.opposingParty, c.taxId)) {
        out.push({ kind: "cliente_es_contraparte", text: `La parte contraria «${q.opposingParty}» coincide con ${c.name}, que es cliente del despacho.`, href: `/clientes/${c.id}`, restricted: false });
      }
    }
  }
  return out;
}
