import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { matterMembers, matterNotes, matters, noteMentions, roles, users } from "@/db/schema";
import { matterAccessSql, rolePermissionColumns, withPermissions } from "./access";
import { hasMatterAccess, type AccessUser } from "./access-rules";
import type { Matter } from "@/db/schema";

/** Personas activas que pueden ver el expediente (las únicas a las que se puede avisar en una nota). */
export async function mentionableUsers(matter: Pick<Matter, "id" | "visibility" | "responsibleId">, excludeId?: number): Promise<{ id: number; name: string }[]> {
  const memberIds = (await db.select({ id: matterMembers.userId }).from(matterMembers).where(eq(matterMembers.matterId, matter.id))).map((m) => m.id);
  const rows = await db
    .select({ id: users.id, name: users.name, ...rolePermissionColumns })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.active, true))
    .orderBy(asc(users.name));
  return rows
    .filter((r) => r.id !== excludeId && hasMatterAccess(withPermissions(r), matter, memberIds))
    .map((r) => ({ id: r.id, name: r.name }));
}

/** Menciones sin leer del usuario, solo de expedientes que todavía puede ver. */
export async function unreadMentions(user: AccessUser, limit = 8) {
  return db
    .select({
      id: noteMentions.id,
      matterId: noteMentions.matterId,
      createdAt: noteMentions.createdAt,
      body: matterNotes.body,
      author: users.name,
      number: matters.number,
      title: matters.title,
    })
    .from(noteMentions)
    .innerJoin(matterNotes, eq(matterNotes.id, noteMentions.noteId))
    .innerJoin(matters, eq(matters.id, noteMentions.matterId))
    .leftJoin(users, eq(users.id, matterNotes.authorId))
    .where(and(eq(noteMentions.userId, user.id), isNull(noteMentions.readAt), matterAccessSql(user, noteMentions.matterId)))
    .orderBy(desc(noteMentions.createdAt))
    .limit(limit);
}

export async function unreadMentionCount(user: AccessUser): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(noteMentions)
    .where(and(eq(noteMentions.userId, user.id), isNull(noteMentions.readAt), matterAccessSql(user, noteMentions.matterId)));
  return r?.n ?? 0;
}
