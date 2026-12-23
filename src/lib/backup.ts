import "server-only";
import { randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { desc, eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { backupRestoreTests, backupRuns } from "@/db/schema";
import { dumpDatabase, restoreDatabase, verifyDump, type BackupDump, type BackupVerification } from "./backup-core";
import { deleteBackupObject, listBackupObjects, readBackupObject, saveBackupObject } from "./storage";

/**
 * Copias de seguridad automáticas (SEC-001). Una al día (la lanza el mantenimiento: planificador interno
 * o cron), guardada en el almacenamiento de documentos bajo «respaldos/», y se conservan BACKUP_KEEP (30).
 * Restaurar: scripts/restaurar-respaldo.ts (ver DEPLOY-RENDER.md, «Copias de seguridad»).
 */
export function backupKeep(): number {
  const n = Number(process.env.BACKUP_KEEP);
  return Number.isInteger(n) && n > 0 ? n : 30;
}

const BACKUP_EVERY_HOURS = 20;

export function backupKeyFor(d: Date): string {
  return `respaldos/respaldo-${d.toISOString().slice(0, 19).replace(/:/g, "-")}.json.gz`;
}

export async function createBackup(): Promise<{ key: string; bytes: number; rows: number }> {
  const started = new Date();
  try {
    const dump = await dumpDatabase((text, params) => pool.query(text, params as unknown[]));
    const data = gzipSync(Buffer.from(JSON.stringify(dump)));
    const key = backupKeyFor(started);
    await saveBackupObject(key, data);
    await db.insert(backupRuns).values({ storageKey: key, bytes: data.length, rows: dump.rows, ok: true });
    const keys = await listBackupObjects();
    for (const old of keys.slice(0, Math.max(0, keys.length - backupKeep()))) await deleteBackupObject(old);
    return { key, bytes: data.length, rows: dump.rows };
  } catch (err) {
    await db.insert(backupRuns).values({ ok: false, error: (err as Error).message.slice(0, 500) });
    throw err;
  }
}

/** Crea la copia del día si la última correcta tiene más de 20 horas. */
export async function runDailyBackup(): Promise<{ key: string; bytes: number; rows: number } | null> {
  if (process.env.BACKUPS_DISABLED === "true") return null;
  const [last] = await db.select({ at: backupRuns.at }).from(backupRuns).where(eq(backupRuns.ok, true)).orderBy(desc(backupRuns.at)).limit(1);
  if (last && Date.now() - last.at.getTime() < BACKUP_EVERY_HOURS * 3600_000) return null;
  return createBackup();
}

export async function readBackup(key: string): Promise<Buffer | null> {
  return readBackupObject(key);
}

export function parseBackup(gz: Buffer): BackupDump {
  return JSON.parse(gunzipSync(gz).toString("utf8")) as BackupDump;
}

export { listBackupObjects };

/** Abre una copia guardada y comprueba que se puede leer y está completa (no toca la base de datos). */
export async function verifyStoredBackup(key: string): Promise<BackupVerification> {
  const gz = await readBackupObject(key);
  if (!gz) return { ok: false, checks: [{ ok: false, label: "Archivo", detail: "La copia no existe o no se puede leer." }], tables: 0, rows: 0 };
  let dump: unknown;
  try {
    dump = parseBackup(gz);
  } catch {
    return { ok: false, checks: [{ ok: false, label: "Archivo", detail: "No se pudo descomprimir: el archivo está dañado." }], tables: 0, rows: 0 };
  }
  const r = await pool.query(`select hash from drizzle.__drizzle_migrations order by created_at desc limit 1`).catch(() => null);
  return verifyDump(dump, { migrationHash: (r?.rows[0]?.hash as string | undefined) ?? null });
}

/* ---------- Restauración de prueba ---------- */

export type RestoreTestResult = { ok: boolean; key: string | null; tables: number; rows: number; ms: number; error?: string };

const TABLE_NAME = /^[a-z_][a-z0-9_]*$/;

/**
 * Restaura la última copia en un ESQUEMA TEMPORAL y comprueba que cada tabla quedó con las filas que trae la
 * copia. Todo ocurre dentro de una transacción que siempre se deshace: los datos reales no se tocan. Se
 * usa `search_path` solo con el esquema temporal, así que si una tabla faltara, la restauración falla en vez
 * de vaciar la real. Cada intento queda en `backup_restore_tests`.
 */
export async function restoreTestLatest(): Promise<RestoreTestResult> {
  const started = Date.now();
  const finish = async (r: Omit<RestoreTestResult, "ms">): Promise<RestoreTestResult> => {
    const out = { ...r, ms: Date.now() - started };
    await db.insert(backupRestoreTests).values({ storageKey: out.key, ok: out.ok, tables: out.tables, rows: out.rows, ms: out.ms, error: out.error?.slice(0, 500) ?? null });
    return out;
  };
  const keys = await listBackupObjects().catch(() => [] as string[]);
  const key = keys.at(-1) ?? null;
  if (!key) return finish({ ok: false, key: null, tables: 0, rows: 0, error: "No hay ninguna copia para probar." });
  const gz = await readBackupObject(key);
  if (!gz) return finish({ ok: false, key, tables: 0, rows: 0, error: "No se pudo leer la copia del almacenamiento." });
  let dump: BackupDump;
  try {
    dump = parseBackup(gz);
  } catch {
    return finish({ ok: false, key, tables: 0, rows: 0, error: "La copia está dañada: no se pudo descomprimir." });
  }
  const mig = await pool.query(`select hash from drizzle.__drizzle_migrations order by created_at desc limit 1`).catch(() => null);
  const check = verifyDump(dump, { migrationHash: (mig?.rows[0]?.hash as string | undefined) ?? null });
  if (!check.ok) return finish({ ok: false, key, tables: check.tables, rows: check.rows, error: check.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.detail}`).join(" ").slice(0, 400) });

  const schema = `restore_test_${randomBytes(4).toString("hex")}`;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local statement_timeout = '180s'");
    await client.query(`create schema "${schema}"`);
    const real = await client.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`);
    const names = real.rows.map((r) => String(r.relname)).filter((t) => TABLE_NAME.test(t) && t in dump.tables);
    for (const t of names) {
      await client.query(`create table "${schema}"."${t}" (like "public"."${t}" including defaults including identity including generated)`);
    }
    // Desde aquí, un nombre sin tabla temporal da error: nunca se resuelve contra «public».
    await client.query(`set local search_path = "${schema}"`);
    const q = (text: string, params?: unknown[]) => client.query(text, params as unknown[]) as Promise<{ rows: Record<string, unknown>[] }>;
    const r = await restoreDatabase(q, dump);
    const bad: string[] = [];
    for (const t of names) {
      const c = await client.query(`select count(*)::int as n from "${schema}"."${t}"`);
      if (Number(c.rows[0].n) !== dump.tables[t].length) bad.push(`${t} (${c.rows[0].n} de ${dump.tables[t].length})`);
    }
    if (bad.length) throw new Error(`Filas distintas tras restaurar: ${bad.slice(0, 5).join(", ")}.`);
    return await finish({ ok: true, key, tables: r.tables, rows: r.rows });
  } catch (err) {
    return await finish({ ok: false, key, tables: 0, rows: 0, error: (err as Error).message });
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
  }
}

const RESTORE_TEST_EVERY_DAYS = 7;

/** Una restauración de prueba a la semana (si hay copias). Un fallo avisa por correo a los administradores. */
export async function runWeeklyRestoreTest(): Promise<RestoreTestResult | null> {
  if (process.env.BACKUPS_DISABLED === "true") return null;
  const [last] = await db.select({ at: backupRestoreTests.at }).from(backupRestoreTests).orderBy(desc(backupRestoreTests.at)).limit(1);
  if (last && Date.now() - last.at.getTime() < RESTORE_TEST_EVERY_DAYS * 86_400_000) return null;
  if ((await listBackupObjects().catch(() => [])).length === 0) return null;
  const r = await restoreTestLatest();
  if (!r.ok) {
    console.error("[respaldo] la restauración de prueba falló:", r.error);
    await notifyRestoreTestFailed(r).catch((e) => console.error("[respaldo] no se pudo avisar del fallo:", e));
  }
  return r;
}

async function notifyRestoreTestFailed(r: RestoreTestResult): Promise<void> {
  const { getReminderConfig, isSmtpConfigured } = await import("./reminders/config");
  const { describeMailError, sendMail } = await import("./reminders/mailer");
  const c = getReminderConfig();
  if (!isSmtpConfigured(c)) return;
  const admins = await db.execute(sql`select u.email from users u join roles ro on ro.id = u.role_id where u.active and (ro.system_key = 'admin' or 'equipo.gestionar' = any(ro.permissions))`);
  const to = (admins.rows as { email: string }[]).map((a) => a.email);
  if (!to.length) return;
  const text = `La restauración de prueba de la última copia de seguridad falló.\n\nMotivo: ${r.error ?? "desconocido"}\n\nRevisa Seguridad › Copias de seguridad en ${c.appUrl} y crea una copia nueva. Una copia que no se puede restaurar no sirve para recuperar el despacho.`;
  try {
    await sendMail(c, { to: to.join(", "), subject: `${c.firmName}: falló la restauración de prueba del respaldo`, text, html: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n\n/g, "</p><p>")}</p>` });
  } catch (err) {
    console.error("[respaldo] aviso por correo:", describeMailError(err, c));
  }
}
