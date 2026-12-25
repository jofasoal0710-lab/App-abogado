import "server-only";
import { desc, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { backupRestoreTests, documents } from "@/db/schema";
import { listBackupObjects } from "./backup";
import { evaluateHealth, type HealthCheck, type HealthFacts } from "./health-core";
import { ocrEnabled } from "./ocr";
import { pushEnabled } from "./push";
import { getReminderConfig, isSmtpConfigured } from "./reminders/config";
import { storageDriver } from "./storage";
import { parseIceServers } from "./video-core";

/** Reúne los datos y evalúa cada comprobación. Nunca devuelve valores secretos: solo si algo está configurado o no. */
export async function loadHealth(now = new Date()): Promise<{ checks: HealthCheck[]; version: string | null; at: Date }> {
  let dbOk = true;
  let dbMs: number | null = null;
  try {
    const t = Date.now();
    await db.execute(sql`select 1`);
    dbMs = Date.now() - t;
  } catch {
    dbOk = false;
  }
  let lastBackupAt: Date | null = null;
  let backupCount = 0;
  let restoreTest: HealthFacts["restoreTest"] = null;
  let pendingDocs = 0;
  if (dbOk) {
    try {
      const keys = (await listBackupObjects()).sort();
      backupCount = keys.length;
      const m = keys.length ? /(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(keys[keys.length - 1]) : null;
      if (m) lastBackupAt = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
    } catch {
      /* sin acceso al almacenamiento: queda como «sin copias» */
    }
    const [t] = await db.select({ ok: backupRestoreTests.ok, at: backupRestoreTests.at }).from(backupRestoreTests).orderBy(desc(backupRestoreTests.id)).limit(1);
    if (t) restoreTest = { ok: t.ok, at: t.at };
    const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(documents).where(isNull(documents.textStatus));
    pendingDocs = p?.n ?? 0;
  }
  const facts: HealthFacts = {
    now,
    dbOk,
    dbMs,
    storage: storageDriver(),
    smtp: isSmtpConfigured(getReminderConfig()),
    turn: !!process.env.VIDEO_ICE_SERVERS?.trim() && parseIceServers(process.env.VIDEO_ICE_SERVERS).some((s) => [s.urls].flat().some((u) => /^turns?:/i.test(u))),
    lastBackupAt,
    backupCount,
    restoreTest,
    push: pushEnabled(),
    ocr: ocrEnabled(),
    pendingDocs,
    production: process.env.NODE_ENV === "production",
  };
  const sha = process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? null;
  return { checks: evaluateHealth(facts), version: sha ? sha.slice(0, 7) : null, at: now };
}
