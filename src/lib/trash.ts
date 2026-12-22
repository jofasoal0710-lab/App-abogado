import "server-only";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getAccessibleMatter } from "./access";
import { asActor } from "./data-audit";
import { indexSoon } from "./document-index";
import { can } from "./permissions";
import { deleteFile, fileExists } from "./storage";
import { MATTER_CHILD_TABLES, TRASH_DAYS, TRASH_FILE_KEEP_DAYS, TRASH_TABLES, isTrashTable, restorableColumns, trashLabel, type TrashTable } from "./trash-core";

type Who = { id: number; permissions: readonly string[] };
export type TrashItem = { auditId: number; table: TrashTable; kind: string; label: string; deletedAt: Date; byId: number | null; byName: string | null; daysLeft: number; canRestore: boolean };

/** Quien administra el equipo ve y recupera lo que borró cualquiera; los demás, solo lo suyo. */
const seesAll = (u: Who) => can(u, "equipo.gestionar");

/** Borra de verdad los archivos de documentos que llevan más de 30 días en la papelera. */
export async function purgeTrashedFiles(): Promise<number> {
  const rows = (
    await db.execute<{ k: string | null }>(sql`
      select data->>'storage_key' as k from data_audit a
      where table_name = 'documents' and op = 'borrado'
        and at < now() - make_interval(days => ${TRASH_DAYS}) and at > now() - make_interval(days => ${TRASH_FILE_KEEP_DAYS + 30})
        and not exists (select 1 from documents d where d.id::text = a.row_id)
      limit 200`)
  ).rows;
  let n = 0;
  for (const r of rows) {
    if (!r.k) continue;
    const used = (await db.execute<{ c: number }>(sql`select count(*)::int as c from documents where storage_key = ${r.k}`)).rows[0];
    if (used && used.c > 0) continue; // otro documento usa el mismo archivo
    await deleteFile(r.k).catch(() => undefined);
    n++;
  }
  return n;
}

type AuditRow = { id: number; table_name: string; row_id: string; at: Date; actor_id: number | null; data: Record<string, unknown>; actor_name: string | null };

/** Lo que esta persona puede recuperar: borrados de los últimos 30 días cuya fila ya no existe, de expedientes a los que tiene acceso. */
export async function listTrash(user: Who & { id: number }): Promise<TrashItem[]> {
  const tables = Object.keys(TRASH_TABLES);
  const mine = seesAll(user) ? sql`true` : sql`a.actor_id = ${user.id}`;
  const rows = (
    await db.execute<AuditRow>(sql`
      select * from (
        select distinct on (a.table_name, a.row_id) a.id, a.table_name, a.row_id, a.at, a.actor_id, a.data, u.name as actor_name
        from data_audit a left join users u on u.id = a.actor_id
        where a.op = 'borrado' and a.table_name in (${sql.join(tables.map((t) => sql`${t}`), sql`, `)})
          and a.at > now() - make_interval(days => ${TRASH_DAYS}) and ${mine}
        order by a.table_name, a.row_id, a.at desc, a.id desc
      ) x order by x.at desc, x.id desc limit 200`)
  ).rows;
  const out: TrashItem[] = [];
  for (const r of rows) {
    if (!isTrashTable(r.table_name)) continue;
    const exists = (await db.execute<{ e: boolean }>(sql`select exists(select 1 from ${sql.identifier(r.table_name)} where id::text = ${r.row_id}) as e`)).rows[0]?.e;
    if (exists) continue;
    if (r.table_name === "matters" && !can(user, "expedientes.borrar")) continue;
    const matterId = r.table_name !== "matters" && typeof r.data.matter_id === "number" ? r.data.matter_id : null;
    if (matterId !== null && !(await getAccessibleMatter(user, matterId))) continue;
    const at = new Date(r.at);
    out.push({
      auditId: Number(r.id),
      table: r.table_name,
      kind: TRASH_TABLES[r.table_name].kind,
      label: trashLabel(r.table_name, r.data),
      deletedAt: at,
      byId: r.actor_id,
      byName: r.actor_name,
      daysLeft: Math.max(0, Math.ceil(TRASH_DAYS - (Date.now() - at.getTime()) / 86_400_000)),
      canRestore: true,
    });
  }
  return out;
}

export type RestoreResult = { ok: true; label: string; table: TrashTable; matterId: number | null } | { ok: false; error: string };

/** Vuelve a poner una fila borrada. Solo quien la borró (o quien administra el equipo), y solo si todo de lo que dependía sigue existiendo. */
export async function restoreFromTrash(user: Who, auditId: number): Promise<RestoreResult> {
  const a = (
    await db.execute<AuditRow>(sql`select a.id, a.table_name, a.row_id, a.at, a.actor_id, a.data, null as actor_name from data_audit a where a.id = ${auditId} and a.op = 'borrado' limit 1`)
  ).rows[0];
  if (!a || !isTrashTable(a.table_name)) return { ok: false, error: "Eso ya no está en la papelera." };
  if (new Date(a.at).getTime() < Date.now() - TRASH_DAYS * 86_400_000) return { ok: false, error: `Pasaron más de ${TRASH_DAYS} días: ya no se puede recuperar.` };
  if (!seesAll(user) && a.actor_id !== user.id) return { ok: false, error: "Solo quien lo borró (o quien administra el equipo) puede recuperarlo." };
  if (a.table_name === "matters") return restoreMatter(user, a);
  const matterId = typeof a.data.matter_id === "number" ? a.data.matter_id : null;
  if (matterId !== null && !(await getAccessibleMatter(user, matterId))) return { ok: false, error: "Ya no tienes acceso a ese expediente." };
  const label = trashLabel(a.table_name, a.data);

  const exists = (await db.execute<{ e: boolean }>(sql`select exists(select 1 from ${sql.identifier(a.table_name)} where id::text = ${a.row_id}) as e`)).rows[0]?.e;
  if (exists) return { ok: false, error: "Eso ya fue recuperado." };
  if (a.table_name === "documents") {
    const key = typeof a.data.storage_key === "string" ? a.data.storage_key : "";
    if (!key || !(await fileExists(key))) return { ok: false, error: "El archivo de ese documento ya no está guardado, así que no se puede recuperar." };
  }

  const cols = restorableColumns(a.data);
  const colList = sql.join(cols.map((c) => sql.identifier(c)), sql`, `);
  try {
    await asActor(user.id, async (tx) => {
      await tx.execute(
        sql`insert into ${sql.identifier(a.table_name)} (${colList}) overriding system value select ${colList} from jsonb_populate_record(null::${sql.identifier(a.table_name)}, ${JSON.stringify(a.data)}::jsonb)`,
      );
    });
  } catch {
    return { ok: false, error: "No se puede recuperar: lo que lo contenía (el expediente o el cliente) ya no existe." };
  }
  if (a.table_name === "documents") indexSoon([Number(a.row_id)]);
  return { ok: true, label, table: a.table_name, matterId };
}

/**
 * Recupera un expediente borrado con lo que se borró con él (notas, plazos, documentos, escritos, horas, gastos…).
 * Todo ocurre en una sola transacción: si algo no se puede volver a poner, no se recupera nada.
 */
async function restoreMatter(user: Who, a: AuditRow): Promise<RestoreResult> {
  if (!can(user, "expedientes.borrar")) return { ok: false, error: "No tienes permiso para recuperar expedientes." };
  const id = Number(a.row_id);
  const label = trashLabel("matters", a.data);
  const exists = (await db.execute<{ e: boolean }>(sql`select exists(select 1 from matters where id = ${id}) as e`)).rows[0]?.e;
  if (exists) return { ok: false, error: "Eso ya fue recuperado." };
  const clientId = Number(a.data.client_id);
  const clientOk = (await db.execute<{ e: boolean }>(sql`select exists(select 1 from clients where id = ${clientId}) as e`)).rows[0]?.e;
  if (!clientOk) return { ok: false, error: "No se puede recuperar: el cliente de ese expediente ya no existe (recupéralo primero desde la papelera)." };
  // Lo que se borró en la misma transacción y colgaba de este expediente.
  const kids = (
    await db.execute<AuditRow>(sql`
      select a.id, a.table_name, a.row_id, a.at, a.actor_id, a.data, null as actor_name from data_audit a
      where a.op = 'borrado' and a.at = ${a.at} and a.table_name in (${sql.join(MATTER_CHILD_TABLES.map((t) => sql`${t}`), sql`, `)})
        and (a.data->>'matter_id') = ${String(id)}
      order by a.id`)
  ).rows;
  // Los documentos necesitan su archivo.
  for (const k of kids) {
    if (k.table_name !== "documents") continue;
    const key = typeof k.data.storage_key === "string" ? k.data.storage_key : "";
    if (!key || !(await fileExists(key))) return { ok: false, error: "No se puede recuperar: el archivo de uno de sus documentos ya no está guardado." };
  }
  const ins = (tx: Parameters<Parameters<typeof asActor>[1]>[0], table: string, data: Record<string, unknown>) => {
    const cols = restorableColumns(data);
    const colList = sql.join(cols.map((c) => sql.identifier(c)), sql`, `);
    return tx.execute(sql`insert into ${sql.identifier(table)} (${colList}) overriding system value select ${colList} from jsonb_populate_record(null::${sql.identifier(table)}, ${JSON.stringify(data)}::jsonb)`);
  };
  try {
    await asActor(user.id, async (tx) => {
      await ins(tx, "matters", a.data);
      // Varias pasadas: algunas filas dependen de otras (p. ej. un recibo de un gasto); se reintenta lo que falló.
      let pending = kids.filter((k) => !(["matters"] as string[]).includes(k.table_name));
      for (let pass = 0; pass < 4 && pending.length; pass++) {
        const failed: AuditRow[] = [];
        for (const k of pending) {
          try {
            await tx.execute(sql`savepoint s_restore`);
            await ins(tx, k.table_name, k.data);
            await tx.execute(sql`release savepoint s_restore`);
          } catch {
            await tx.execute(sql`rollback to savepoint s_restore`);
            failed.push(k);
          }
        }
        if (failed.length === pending.length) break;
        pending = failed;
      }
      if (pending.length) throw new Error("restore_incomplete");
    });
  } catch {
    return { ok: false, error: "No se pudo recuperar el expediente completo, y no se recuperó nada. Avisa a quien administra la app." };
  }
  const docIds = kids.filter((k) => k.table_name === "documents").map((k) => Number(k.row_id));
  if (docIds.length) indexSoon(docIds);
  return { ok: true, label, table: "matters", matterId: id };
}

/* ---------- «Deshacer» justo después de borrar ---------- */

const UNDO_COOKIE = "undo_borrado";
const UNDO_SECONDS = 180;

/** Deja listo el aviso «Se borró X. Deshacer» para la siguiente pantalla (busca el registro del borrado que acaba de ocurrir). */
export async function offerUndo(userId: number, table: TrashTable, rowId: number): Promise<void> {
  const a = (await db.execute<AuditRow>(sql`select a.id, a.table_name, a.row_id, a.at, a.actor_id, a.data, null as actor_name from data_audit a where a.table_name = ${table} and a.row_id = ${String(rowId)} and a.op = 'borrado' and a.actor_id = ${userId} order by a.id desc limit 1`)).rows[0];
  if (!a) return;
  const jar = await cookies();
  jar.set(UNDO_COOKIE, JSON.stringify({ id: Number(a.id), label: trashLabel(table, a.data), kind: TRASH_TABLES[table].kind }), { httpOnly: true, sameSite: "lax", maxAge: UNDO_SECONDS, path: "/", secure: process.env.NODE_ENV === "production" });
}

export async function pendingUndo(): Promise<{ id: number; label: string; kind: string } | null> {
  const raw = (await cookies()).get(UNDO_COOKIE)?.value;
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { id?: unknown; label?: unknown; kind?: unknown };
    if (typeof v.id !== "number" || typeof v.label !== "string" || typeof v.kind !== "string") return null;
    return { id: v.id, label: v.label.slice(0, 80), kind: v.kind.slice(0, 30) };
  } catch {
    return null;
  }
}

export async function clearUndo(): Promise<void> {
  (await cookies()).delete(UNDO_COOKIE);
}
