"use server";

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { clients, matters } from "@/db/schema";
import { clientAccessSql } from "@/lib/access";
import { logAccessChange } from "@/lib/access-log";
import { describeVisibility, minimumMatterVisibility } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { stampSessionActor } from "@/lib/data-audit";
import { IMPORT_FIELDS, buildPreview, guessMapping, previewSummary, type Mapping, type PreviewRow } from "@/lib/import-clients";
import { nextMatterNumber } from "@/lib/matter-number";
import { can } from "@/lib/permissions";
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, readSpreadsheet } from "@/lib/spreadsheet";

const NO_PERMISSION = "No tienes permiso para importar clientes (hace falta «Gestionar clientes»).";

export type ReadResult = { error: string } | { headers: string[]; rows: string[][]; mapping: Mapping; fileName: string };

/** Paso 1: lee el archivo y propone qué columna es cada dato. No guarda nada. */
export async function readImportFileAction(formData: FormData): Promise<ReadResult> {
  const user = await requireUser();
  if (!can(user, "clientes.gestionar")) return { error: NO_PERMISSION };
  const f = formData.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Elige un archivo de Excel (.xlsx) o CSV." };
  if (f.size > MAX_IMPORT_BYTES) return { error: "El archivo pesa más de 5 MB. Divídelo en partes." };
  try {
    const sheet = await readSpreadsheet(new Uint8Array(await f.arrayBuffer()), f.name);
    return { ...sheet, mapping: guessMapping(sheet.headers), fileName: f.name.slice(0, 120) };
  } catch (e) {
    return { error: e instanceof Error && /Excel|CSV|datos|hoja|xls/i.test(e.message) ? e.message : "No se pudo leer el archivo. Comprueba que sea un Excel (.xlsx) o un CSV." };
  }
}

function cleanInput(rows: unknown, mapping: unknown): { rows: string[][]; mapping: Mapping } | null {
  if (!Array.isArray(rows) || rows.length > MAX_IMPORT_ROWS) return null;
  const cleanRows = rows.map((r) => (Array.isArray(r) ? r.slice(0, 200).map((c) => String(c ?? "").slice(0, 5000)) : []));
  const m: Mapping = {};
  if (mapping && typeof mapping === "object") {
    for (const k of Object.keys(IMPORT_FIELDS) as (keyof typeof IMPORT_FIELDS)[]) {
      const v = (mapping as Record<string, unknown>)[k];
      if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 200) m[k] = v;
    }
  }
  return { rows: cleanRows, mapping: m };
}

/** Cédulas que ya existen: las que el usuario puede ver (se reutilizan) y las que no (no se tocan). */
async function existingIds(user: Awaited<ReturnType<typeof requireUser>>, taxIds: string[]) {
  if (!taxIds.length) return { visible: new Map<string, number>(), hidden: new Set<string>() };
  const all = await db.select({ id: clients.id, taxId: clients.taxId }).from(clients).where(and(isNotNull(clients.taxId), inArray(clients.taxId, taxIds)));
  const vis = all.length ? await db.select({ id: clients.id, taxId: clients.taxId }).from(clients).where(and(inArray(clients.id, all.map((c) => c.id)), clientAccessSql(user, clients.id))) : [];
  const visible = new Map(vis.map((c) => [c.taxId!, c.id]));
  const hidden = new Set(all.filter((c) => !visible.has(c.taxId!)).map((c) => c.taxId!));
  return { visible, hidden };
}

async function review(user: Awaited<ReturnType<typeof requireUser>>, rows: string[][], mapping: Mapping) {
  const first = buildPreview(rows, mapping, new Set());
  const ids = [...new Set(first.map((r) => r.client.taxId).filter((x): x is string => !!x))];
  const { visible, hidden } = await existingIds(user, ids);
  const preview = buildPreview(rows, mapping, new Set(visible.keys())).map((r): PreviewRow => {
    if (r.client.taxId && hidden.has(r.client.taxId)) return { ...r, status: "error", messages: ["Ya hay un cliente con esa identificación al que no tienes acceso: pídele a quien lo lleva que lo revise."] };
    return r;
  });
  return { preview, visible };
}

export type PreviewResult = { error: string } | { preview: PreviewRow[]; summary: ReturnType<typeof previewSummary> };

/** Paso 2: revisa todas las filas con la asignación de columnas elegida. No guarda nada. */
export async function previewImportAction(rows: unknown, mapping: unknown): Promise<PreviewResult> {
  const user = await requireUser();
  if (!can(user, "clientes.gestionar")) return { error: NO_PERMISSION };
  const input = cleanInput(rows, mapping);
  if (!input) return { error: `Como máximo ${MAX_IMPORT_ROWS} filas por importación.` };
  if (input.mapping.name === undefined || input.mapping.taxId === undefined) return { error: "Indica qué columna tiene el nombre y cuál la cédula." };
  const { preview } = await review(user, input.rows, input.mapping);
  return { preview, summary: previewSummary(preview) };
}

export type ImportResult = { error: string } | { clients: number; matters: number; skipped: number };

/** Paso 3: guarda. Vuelve a revisar todo en el servidor; las filas con errores se omiten. Todo o nada. */
export async function runImportAction(rows: unknown, mapping: unknown): Promise<ImportResult> {
  const user = await requireUser();
  if (!can(user, "clientes.gestionar")) return { error: NO_PERMISSION };
  const input = cleanInput(rows, mapping);
  if (!input || input.mapping.name === undefined || input.mapping.taxId === undefined) return { error: "Los datos de la importación no son válidos. Vuelve a subir el archivo." };
  const { preview, visible } = await review(user, input.rows, input.mapping);
  const ok = preview.filter((r) => r.status !== "error");
  if (!ok.length) return { error: "No hay ninguna fila válida para importar." };
  let nClients = 0;
  let nMatters = 0;
  try {
    await db.transaction(async (tx) => {
      await stampSessionActor(tx);
      const ids = new Map(visible);
      for (const r of ok) {
        if (r.status === "nuevo" && r.client.taxId) {
          const [c] = await tx.insert(clients).values({ ...r.client, createdById: user.id }).returning({ id: clients.id });
          ids.set(r.client.taxId, c.id);
          nClients++;
        }
      }
      const confidential = new Set(
        visible.size ? (await tx.select({ id: clients.id }).from(clients).where(and(inArray(clients.id, [...visible.values()]), eq(clients.visibility, "confidencial")))).map((c) => c.id) : [],
      );
      for (const r of ok) {
        if (!r.matter || !r.client.taxId) continue;
        const clientId = ids.get(r.client.taxId);
        if (!clientId) continue;
        const number = await nextMatterNumber(tx);
        // Igual que en el alta normal: un cliente confidencial nunca tiene expedientes abiertos.
        const visibility = minimumMatterVisibility({ visibility: confidential.has(clientId) ? "confidencial" : "abierto" }, "abierto");
        const [m] = await tx.insert(matters).values({ ...r.matter, number, clientId, visibility, responsibleId: user.id, description: "Importado desde una hoja de cálculo." }).returning({ id: matters.id });
        if (visibility !== "abierto") await logAccessChange(m.id, user.id, "visibilidad", `Visibilidad: ${describeVisibility(visibility)} (el cliente es confidencial)`, tx);
        nMatters++;
      }
    });
  } catch (err) {
    console.error("[importar] Falló la importación:", err);
    return { error: "No se pudo completar la importación (no se guardó nada). Inténtalo de nuevo." };
  }
  revalidatePath("/clientes");
  revalidatePath("/expedientes");
  return { clients: nClients, matters: nMatters, skipped: preview.length - ok.length };
}
