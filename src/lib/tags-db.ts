import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentTags, matterTags, tags } from "@/db/schema";

export type TagRow = { id: number; name: string; color: string };

export async function allTags(): Promise<TagRow[]> {
  return db.select({ id: tags.id, name: tags.name, color: tags.color }).from(tags).orderBy(asc(sql`lower(${tags.name})`));
}

export async function tagsForMatters(ids: number[]): Promise<Map<number, TagRow[]>> {
  const map = new Map<number, TagRow[]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ matterId: matterTags.matterId, id: tags.id, name: tags.name, color: tags.color })
    .from(matterTags)
    .innerJoin(tags, eq(tags.id, matterTags.tagId))
    .where(inArray(matterTags.matterId, ids))
    .orderBy(asc(sql`lower(${tags.name})`));
  for (const r of rows) map.set(r.matterId, [...(map.get(r.matterId) ?? []), { id: r.id, name: r.name, color: r.color }]);
  return map;
}

export async function tagsForDocuments(ids: number[]): Promise<Map<number, TagRow[]>> {
  const map = new Map<number, TagRow[]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ documentId: documentTags.documentId, id: tags.id, name: tags.name, color: tags.color })
    .from(documentTags)
    .innerJoin(tags, eq(tags.id, documentTags.tagId))
    .where(inArray(documentTags.documentId, ids))
    .orderBy(asc(sql`lower(${tags.name})`));
  for (const r of rows) map.set(r.documentId, [...(map.get(r.documentId) ?? []), { id: r.id, name: r.name, color: r.color }]);
  return map;
}

/** Condición SQL: el expediente tiene la etiqueta. */
export const matterHasTag = (matterIdCol: Parameters<typeof eq>[0], tagId: number) =>
  sql`exists (select 1 from ${matterTags} mt where mt.matter_id = ${matterIdCol} and mt.tag_id = ${tagId})`;

export const documentHasTag = (docIdCol: Parameters<typeof eq>[0], tagId: number) =>
  sql`exists (select 1 from ${documentTags} dt where dt.document_id = ${docIdCol} and dt.tag_id = ${tagId})`;

export async function tagUsage(): Promise<{ id: number; matters: number; documents: number }[]> {
  const [m, d] = await Promise.all([
    db.select({ id: matterTags.tagId, n: sql<number>`count(*)::int` }).from(matterTags).groupBy(matterTags.tagId),
    db.select({ id: documentTags.tagId, n: sql<number>`count(*)::int` }).from(documentTags).groupBy(documentTags.tagId),
  ]);
  const ids = new Set([...m.map((x) => x.id), ...d.map((x) => x.id)]);
  return [...ids].map((id) => ({ id, matters: m.find((x) => x.id === id)?.n ?? 0, documents: d.find((x) => x.id === id)?.n ?? 0 }));
}

