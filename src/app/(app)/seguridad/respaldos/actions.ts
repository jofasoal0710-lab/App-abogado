"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/auth";
import { createBackup, restoreTestLatest, verifyStoredBackup } from "@/lib/backup";
import type { BackupVerification } from "@/lib/backup-core";
import { BACKUP_KEY_PATTERN } from "@/lib/storage";

export async function backupNowAction(): Promise<ActionState> {
  await requirePermission("equipo.gestionar");
  try {
    const r = await createBackup();
    revalidatePath("/seguridad/respaldos");
    return { ok: `Copia creada: ${r.rows} filas (${Math.round(r.bytes / 1024)} KB).` };
  } catch (err) {
    return { error: `No se pudo crear la copia: ${(err as Error).message}` };
  }
}

export type VerifyState = { key: string; result: BackupVerification } | { error: string } | undefined;

/** Abre una copia y comprueba que está completa, sin tocar la base de datos. */
export async function verifyBackupAction(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  await requirePermission("equipo.gestionar");
  const key = String(formData.get("key") ?? "");
  if (!BACKUP_KEY_PATTERN.test(key)) return { error: "Elige una copia de la lista." };
  return { key, result: await verifyStoredBackup(key) };
}

/** Restaura la última copia en un esquema temporal y comprueba que quedó completa (no toca los datos reales). */
export async function restoreTestAction(): Promise<ActionState> {
  await requirePermission("equipo.gestionar");
  try {
    const r = await restoreTestLatest();
    revalidatePath("/seguridad/respaldos");
    return r.ok ? { ok: `Restauración de prueba correcta: ${r.tables} tablas y ${r.rows} filas en ${(r.ms / 1000).toFixed(1)} s.` } : { error: `La restauración de prueba falló: ${r.error ?? "motivo desconocido"}` };
  } catch (err) {
    return { error: `No se pudo hacer la prueba: ${(err as Error).message}` };
  }
}
