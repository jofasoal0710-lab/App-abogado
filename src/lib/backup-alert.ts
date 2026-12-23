import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { backupRestoreTests } from "@/db/schema";

/** Aviso para los administradores cuando la última restauración de prueba del respaldo falló (null si todo bien o aún no hay pruebas). */
export async function restoreTestAlert(): Promise<string | null> {
  const [last] = await db.select({ ok: backupRestoreTests.ok }).from(backupRestoreTests).orderBy(desc(backupRestoreTests.at)).limit(1);
  return last && !last.ok ? "La última restauración de prueba del respaldo falló: revisa Seguridad › Copias de seguridad." : null;
}
