import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, invoices, matters, paymentNotices, portalMessages, users } from "@/db/schema";
import { invoiceAccessSql, matterAccessSql } from "./access";
import type { CurrentUser } from "./auth";
import { can } from "./permissions";

/** Los mensajes de un expediente, del más antiguo al más reciente. */
export async function threadFor(matterId: number) {
  return db
    .select({ id: portalMessages.id, side: portalMessages.fromSide, body: portalMessages.body, readAt: portalMessages.readAt, createdAt: portalMessages.createdAt, author: users.name })
    .from(portalMessages)
    .leftJoin(users, eq(users.id, portalMessages.authorId))
    .where(eq(portalMessages.matterId, matterId))
    .orderBy(asc(portalMessages.createdAt), asc(portalMessages.id));
}

/** Los mensajes de todos los expedientes de un cliente (lo que ve él en su portal). */
export async function threadsForClient(clientId: number, matterIds: number[]) {
  if (!matterIds.length) return [];
  return db
    .select({ id: portalMessages.id, matterId: portalMessages.matterId, side: portalMessages.fromSide, body: portalMessages.body, readAt: portalMessages.readAt, createdAt: portalMessages.createdAt })
    .from(portalMessages)
    .where(and(eq(portalMessages.clientId, clientId), inArray(portalMessages.matterId, matterIds)))
    .orderBy(asc(portalMessages.createdAt), asc(portalMessages.id));
}

/** Expedientes con mensajes del cliente sin leer, entre los que la persona puede ver. */
export async function unreadClientMessages(user: CurrentUser) {
  return db
    .select({ matterId: matters.id, number: matters.number, title: matters.title, client: clients.name, n: sql<number>`count(*)::int`, last: sql<Date>`max(${portalMessages.createdAt})` })
    .from(portalMessages)
    .innerJoin(matters, eq(matters.id, portalMessages.matterId))
    .innerJoin(clients, eq(clients.id, portalMessages.clientId))
    .where(and(eq(portalMessages.fromSide, "cliente"), isNull(portalMessages.readAt), matterAccessSql(user, matters.id)))
    .groupBy(matters.id, matters.number, matters.title, clients.name)
    .orderBy(desc(sql`max(${portalMessages.createdAt})`))
    .limit(50);
}

/** «Ya pagué» pendientes de revisar (solo quien ve la facturación). */
export async function pendingPaymentNotices(user: CurrentUser) {
  if (!can(user, "facturacion.ver")) return [];
  return db
    .select({ id: paymentNotices.id, invoiceId: paymentNotices.invoiceId, number: invoices.number, client: clients.name, amountCents: paymentNotices.amountCents, reference: paymentNotices.reference, note: paymentNotices.note, createdAt: paymentNotices.createdAt })
    .from(paymentNotices)
    .innerJoin(invoices, eq(invoices.id, paymentNotices.invoiceId))
    .innerJoin(clients, eq(clients.id, paymentNotices.clientId))
    .where(and(eq(paymentNotices.status, "pendiente"), invoiceAccessSql(user)))
    .orderBy(asc(paymentNotices.createdAt))
    .limit(50);
}
