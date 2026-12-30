import "server-only";
import { and, desc, eq, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db } from "@/db";
import { documents, events, invoices, matterAccessLog, matterAccessRequests, matterMembers, matterNotes, matters, timeEntries, users, type Matter } from "@/db/schema";
import { clientAccessSql, getAccessibleMatter, matterAccessSql } from "./access";
import { GRANT_DURATIONS, WRITE_DENIED, canWriteMatter, grantExpiry, grantIsActive, type AccessUser, type GrantDuration } from "./access-rules";
import { can } from "./permissions";

export { WRITE_DENIED };

/**
 * «El usuario puede MODIFICAR el expediente cuyo id está en `matterIdCol`»: además de verlo, lo lleva él, es miembro, administra
 * el acceso o tiene un permiso aprobado y vigente. Traducción SQL de canWriteMatter() (access-rules.ts).
 * `orNone: true` deja pasar también las filas sin expediente.
 */
export function matterWriteSql(user: AccessUser, matterIdCol: SQLWrapper, opts: { orNone?: boolean } = {}): SQL {
  const supervisor = can(user, "expedientes.gestionar_acceso") ? sql`true` : sql`false`;
  const writable = sql`exists (
    select 1 from "matters" as m_w
    where m_w."id" = ${matterIdCol}
      and (
        m_w."responsible_id" is null
        or m_w."responsible_id" = ${user.id}
        or ${supervisor}
        or exists (select 1 from "matter_members" as mm_w where mm_w."matter_id" = m_w."id" and mm_w."user_id" = ${user.id})
        or exists (
          select 1 from "matter_access_requests" as r_w
          where r_w."matter_id" = m_w."id" and r_w."requester_id" = ${user.id} and r_w."status" = 'aprobada'
            and (r_w."expires_at" is null or r_w."expires_at" > now())
        )
      )
  )`;
  const both = sql`(${matterAccessSql(user, matterIdCol)} and ${writable})`;
  return opts.orNone ? sql`(${matterIdCol} is null or ${both})` : both;
}

/** Expediente si existe, se puede ver Y se puede modificar; null en cualquier otro caso. Para acciones que cambian algo. */
export async function getWritableMatter(user: AccessUser, matterId: number): Promise<Matter | null> {
  const [m] = await db.select().from(matters).where(and(eq(matters.id, matterId), matterWriteSql(user, matters.id))).limit(1);
  return m ?? null;
}

/** Igual que canAccessMatterOrNone pero para modificar (un evento o factura sin expediente siempre se permite). */
export async function canWriteMatterOrNone(user: AccessUser, matterId: number | null): Promise<boolean> {
  return matterId === null ? true : (await getWritableMatter(user, matterId)) !== null;
}

async function exists(query: Promise<{ id: number }[]>): Promise<boolean> {
  return (await query).length > 0;
}
export const canWriteEvent = (user: AccessUser, id: number) =>
  exists(db.select({ id: events.id }).from(events).where(and(eq(events.id, id), matterWriteSql(user, events.matterId, { orNone: true }))).limit(1));
/** Modificar un evento: poder editar su expediente, o que sea una tarea o plazo asignado a esta persona (puede marcarla hecha o moverla). */
export const canActOnEvent = (user: AccessUser, id: number) =>
  exists(
    db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, id), matterAccessSql(user, events.matterId, { orNone: true }), sql`(${events.assignedId} = ${user.id} or ${matterWriteSql(user, events.matterId, { orNone: true })})`))
      .limit(1),
  );
export const canWriteDocument = (user: AccessUser, id: number) =>
  exists(db.select({ id: documents.id }).from(documents).where(and(eq(documents.id, id), matterWriteSql(user, documents.matterId))).limit(1));
export const canWriteTimeEntry = (user: AccessUser, id: number) =>
  exists(db.select({ id: timeEntries.id }).from(timeEntries).where(and(eq(timeEntries.id, id), matterWriteSql(user, timeEntries.matterId))).limit(1));
export const canWriteNote = (user: AccessUser, id: number) =>
  exists(db.select({ id: matterNotes.id }).from(matterNotes).where(and(eq(matterNotes.id, id), matterWriteSql(user, matterNotes.matterId))).limit(1));
/** Factura con expediente: sigue al expediente; suelta: sigue al cliente (como invoiceAccessSql). */
export const canWriteInvoice = (user: AccessUser, id: number) =>
  exists(
    db
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(
          eq(invoices.id, id),
          sql`(
            (${invoices.matterId} is null and ${clientAccessSql(user, invoices.clientId)})
            or (${invoices.matterId} is not null and ${matterWriteSql(user, invoices.matterId)})
          )`,
        ),
      )
      .limit(1),
  );

/* ---- Estado de un expediente para quien lo mira (páginas) ---- */

export type WriteState = {
  canWrite: boolean;
  /** Quién lo lleva (para decir «pídele acceso a…»). */
  owner: { id: number; name: string } | null;
  /** Administración entrando a un expediente ajeno: puede, y queda registrado. */
  supervisorOnOthers: boolean;
  /** Último pedido de esta persona sobre este expediente. */
  request: { id: number; status: string; createdAt: Date; expiresAt: Date | null; message: string | null } | null;
  /** Permiso aprobado vigente (con su vencimiento). */
  grantUntil: Date | null | undefined;
};

export async function getWriteState(user: AccessUser, matter: Pick<Matter, "id" | "responsibleId">): Promise<WriteState> {
  const [members, reqs, owner] = await Promise.all([
    db.select({ userId: matterMembers.userId }).from(matterMembers).where(eq(matterMembers.matterId, matter.id)),
    db
      .select()
      .from(matterAccessRequests)
      .where(and(eq(matterAccessRequests.matterId, matter.id), eq(matterAccessRequests.requesterId, user.id)))
      .orderBy(desc(matterAccessRequests.id))
      .limit(5),
    matter.responsibleId ? db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, matter.responsibleId)).limit(1) : Promise.resolve([]),
  ]);
  const active = reqs.find((r) => grantIsActive(r));
  const canWrite = canWriteMatter(user, matter, { memberIds: members.map((m) => m.userId), hasActiveGrant: !!active });
  const own = matter.responsibleId === user.id || matter.responsibleId === null;
  const last = reqs[0] ?? null;
  return {
    canWrite,
    owner: owner[0] ?? null,
    supervisorOnOthers: canWrite && !own && !active && !members.some((m) => m.userId === user.id) && can(user, "expedientes.gestionar_acceso"),
    request: last ? { id: last.id, status: last.status, createdAt: last.createdAt, expiresAt: last.expiresAt, message: last.message } : null,
    grantUntil: active ? active.expiresAt : undefined,
  };
}

/* ---- Pedidos de acceso ---- */

export type RequestResult = { ok: true } | { ok: false; error: string };

/** Pide acceso para editar. Solo si lo puede ver, no puede editar ya y no tiene un pedido abierto. */
export async function requestWriteAccess(user: AccessUser, matterId: number, message: string | null): Promise<{ ok: true; requestId: number; ownerId: number; number: string } | { ok: false; error: string }> {
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter) return { ok: false, error: "No tienes acceso a este expediente." };
  const state = await getWriteState(user, matter);
  if (state.canWrite) return { ok: false, error: "Ya puedes modificar este expediente." };
  if (!matter.responsibleId) return { ok: false, error: "Este expediente no tiene a nadie asignado." };
  if (state.request?.status === "pendiente") return { ok: false, error: "Ya enviaste un pedido: espera la respuesta de quien lleva el expediente." };
  const msg = (message ?? "").trim().slice(0, 500) || null;
  let requestId = 0;
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(matterAccessRequests).values({ matterId, requesterId: user.id, ownerId: matter.responsibleId, message: msg }).returning({ id: matterAccessRequests.id });
      requestId = row.id;
      await tx.insert(matterAccessLog).values({ matterId, actorId: user.id, action: "solicitud", detail: msg ? `Pidió acceso para editar: ${msg.slice(0, 120)}` : "Pidió acceso para editar" });
    });
  } catch {
    return { ok: false, error: "Ya enviaste un pedido: espera la respuesta de quien lleva el expediente." };
  }
  return { ok: true, requestId, ownerId: matter.responsibleId, number: matter.number };
}

/** Pedidos pendientes que le llegan a esta persona (los expedientes que lleva; la administración ve todos). */
export function pendingRequestsFor(user: AccessUser) {
  const mine = can(user, "expedientes.gestionar_acceso") ? sql`true` : sql`${matterAccessRequests.ownerId} = ${user.id}`;
  return db
    .select({
      id: matterAccessRequests.id,
      matterId: matterAccessRequests.matterId,
      number: matters.number,
      title: matters.title,
      requesterId: matterAccessRequests.requesterId,
      requester: users.name,
      message: matterAccessRequests.message,
      createdAt: matterAccessRequests.createdAt,
    })
    .from(matterAccessRequests)
    .innerJoin(matters, eq(matters.id, matterAccessRequests.matterId))
    .innerJoin(users, eq(users.id, matterAccessRequests.requesterId))
    .where(and(eq(matterAccessRequests.status, "pendiente"), mine, matterAccessSql(user, matters.id)))
    .orderBy(matterAccessRequests.createdAt);
}

export async function pendingRequestCount(user: AccessUser): Promise<number> {
  return (await pendingRequestsFor(user)).length;
}

/** Permisos aprobados y vigentes de los expedientes de esta persona (para revocarlos). */
export function activeGrantsFor(user: AccessUser) {
  const mine = can(user, "expedientes.gestionar_acceso") ? sql`true` : sql`${matterAccessRequests.ownerId} = ${user.id}`;
  return db
    .select({
      id: matterAccessRequests.id,
      matterId: matterAccessRequests.matterId,
      number: matters.number,
      title: matters.title,
      requester: users.name,
      expiresAt: matterAccessRequests.expiresAt,
      decidedAt: matterAccessRequests.decidedAt,
    })
    .from(matterAccessRequests)
    .innerJoin(matters, eq(matters.id, matterAccessRequests.matterId))
    .innerJoin(users, eq(users.id, matterAccessRequests.requesterId))
    .where(and(eq(matterAccessRequests.status, "aprobada"), sql`(${matterAccessRequests.expiresAt} is null or ${matterAccessRequests.expiresAt} > now())`, mine, matterAccessSql(user, matters.id)))
    .orderBy(desc(matterAccessRequests.decidedAt));
}

/** Quien puede decidir sobre un pedido: quien lleva el expediente o la administración. */
async function loadForDecision(user: AccessUser, requestId: number) {
  const [r] = await db.select().from(matterAccessRequests).where(eq(matterAccessRequests.id, requestId)).limit(1);
  if (!r) return null;
  const matter = await getAccessibleMatter(user, r.matterId);
  if (!matter) return null;
  const isOwner = r.ownerId === user.id || matter.responsibleId === user.id;
  if (!isOwner && !can(user, "expedientes.gestionar_acceso")) return null;
  return r;
}

export async function decideRequest(user: AccessUser, requestId: number, decision: "aprobar" | "rechazar", duration: GrantDuration = "24h"): Promise<RequestResult> {
  const r = await loadForDecision(user, requestId);
  if (!r) return { ok: false, error: "No encontramos ese pedido." };
  if (r.status !== "pendiente") return { ok: false, error: "Ese pedido ya fue respondido." };
  if (decision === "aprobar" && !(duration in GRANT_DURATIONS)) return { ok: false, error: "Elige por cuánto tiempo." };
  const approve = decision === "aprobar";
  const expiresAt = approve ? grantExpiry(duration) : null;
  await db.transaction(async (tx) => {
    await tx
      .update(matterAccessRequests)
      .set({ status: approve ? "aprobada" : "rechazada", decidedById: user.id, decidedAt: new Date(), expiresAt })
      .where(and(eq(matterAccessRequests.id, requestId), eq(matterAccessRequests.status, "pendiente")));
    const [who] = await tx.select({ name: users.name }).from(users).where(eq(users.id, r.requesterId)).limit(1);
    await tx.insert(matterAccessLog).values({
      matterId: r.matterId,
      actorId: user.id,
      action: approve ? "solicitud_aprobada" : "solicitud_rechazada",
      detail: approve ? `Aprobó que ${who?.name ?? "alguien"} edite (${GRANT_DURATIONS[duration].label.toLowerCase()})` : `Rechazó el pedido de ${who?.name ?? "alguien"}`,
    });
  });
  return { ok: true };
}

export async function revokeGrant(user: AccessUser, requestId: number): Promise<RequestResult> {
  const r = await loadForDecision(user, requestId);
  if (!r || r.status !== "aprobada") return { ok: false, error: "No encontramos ese permiso." };
  await db.transaction(async (tx) => {
    await tx.update(matterAccessRequests).set({ status: "revocada", decidedById: user.id, decidedAt: new Date() }).where(eq(matterAccessRequests.id, requestId));
    const [who] = await tx.select({ name: users.name }).from(users).where(eq(users.id, r.requesterId)).limit(1);
    await tx.insert(matterAccessLog).values({ matterId: r.matterId, actorId: user.id, action: "solicitud_revocada", detail: `Quitó el permiso de edición a ${who?.name ?? "alguien"}` });
  });
  return { ok: true };
}

/** Pedidos de esta persona (para decirle cómo van). */
export function myRequests(userId: number) {
  return db
    .select({ id: matterAccessRequests.id, matterId: matterAccessRequests.matterId, number: matters.number, status: matterAccessRequests.status, expiresAt: matterAccessRequests.expiresAt, createdAt: matterAccessRequests.createdAt })
    .from(matterAccessRequests)
    .innerJoin(matters, eq(matters.id, matterAccessRequests.matterId))
    .where(and(eq(matterAccessRequests.requesterId, userId), inArray(matterAccessRequests.status, ["pendiente", "aprobada", "rechazada", "revocada"])))
    .orderBy(desc(matterAccessRequests.id))
    .limit(30);
}
