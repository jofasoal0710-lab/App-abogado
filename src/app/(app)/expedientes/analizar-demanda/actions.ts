"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { clients, demandAnalyses, demandIntakes, documents, matterMembers, matters, users } from "@/db/schema";
import { intOrNull, optStr, str, type ActionState } from "@/lib/actions";
import { getAccessibleClient } from "@/lib/access";
import { logAccessChange } from "@/lib/access-log";
import { ACCESS_DENIED, CLIENT_ACCESS_DENIED, describeVisibility, minimumMatterVisibility } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { stampSessionActor } from "@/lib/data-audit";
import { analyzeDemand, type DemandAnalysis } from "@/lib/demand-analysis";
import { extractStoredText } from "@/lib/demand-db";
import { findPartyIds, parseIdentification, partiesOf, proposeMatterTitle, type IntakeParty } from "@/lib/demand-intake";
import { indexSoon } from "@/lib/document-index";
import { formatBytes, mimeForFilename, sanitizeFilename } from "@/lib/file-types";
import { nextMatterNumber } from "@/lib/matter-number";
import { getWritableMatter } from "@/lib/matter-write";
import { deleteFile, saveServerFile } from "@/lib/storage";
import { todayISO } from "@/lib/dates";

const PASTE_MIN_WORDS = 40;
const AREAS = ["civil", "penal", "laboral", "mercantil", "familia", "administrativo", "fiscal", "inmobiliario", "otros"] as const;
type Area = (typeof AREAS)[number];

/** Lee la demanda subida (PDF o Word) o pegada, la analiza y abre la pantalla de revisión. No crea nada todavía. */
export async function startIntakeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const file = formData.get("file");
  const pasted = str(formData, "text");
  let text: string;
  let name: string;
  let storageKey: string | null = null;
  let mimeType: string | null = null;
  let sizeBytes: number | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > config.maxUploadBytes) return { error: `El archivo supera el máximo de ${formatBytes(config.maxUploadBytes)}.` };
    name = sanitizeFilename(file.name);
    mimeType = mimeForFilename(name);
    if (!mimeType || !/(pdf|word|rtf|text|opendocument\.text)/.test(mimeType)) return { error: "Sube la demanda en PDF, Word (.doc o .docx), RTF o texto." };
    storageKey = await saveServerFile(Buffer.from(await file.arrayBuffer()), name, mimeType);
    sizeBytes = file.size;
    const r = await extractStoredText(storageKey, mimeType);
    if (!r.ok) {
      await deleteFile(storageKey).catch(() => {});
      return { error: r.error };
    }
    text = r.text;
  } else if (pasted) {
    if (pasted.split(/\s+/).length < PASTE_MIN_WORDS) return { error: "El texto pegado es demasiado corto para ser una demanda." };
    text = pasted.slice(0, 400_000);
    name = "Texto pegado";
  } else {
    return { error: "Elige el archivo de la demanda o pega su texto." };
  }
  const analysis = analyzeDemand(text);
  const parties = findPartyIds(text, partiesOf(analysis));
  const [row] = await db.insert(demandIntakes).values({ createdById: user.id, name, mimeType, sizeBytes, storageKey, text, analysis, parties }).returning({ id: demandIntakes.id });
  redirect(`/expedientes/analizar-demanda/${row.id}`);
}

async function ownIntake(id: number) {
  const user = await requireUser();
  const [row] = await db.select().from(demandIntakes).where(and(eq(demandIntakes.id, id), eq(demandIntakes.createdById, user.id)));
  return row ? { user, row } : null;
}

export async function discardIntakeAction(id: number) {
  const ctx = await ownIntake(id);
  if (!ctx) return;
  await db.delete(demandIntakes).where(eq(demandIntakes.id, id));
  if (ctx.row.storageKey) await deleteFile(ctx.row.storageKey).catch(() => {});
  revalidatePath("/expedientes/analizar-demanda");
  redirect("/expedientes/analizar-demanda");
}

/**
 * Confirma la revisión: usa o crea el cliente, usa o crea el expediente, adjunta la demanda y, si el cliente es la parte
 * demandada, abre la mesa de contestación. Lo que la persona corrigió en la pantalla es lo que manda.
 */
export async function confirmIntakeAction(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await ownIntake(id);
  if (!ctx) return { error: "Esta demanda ya se confirmó o se descartó." };
  const { user, row } = ctx;
  const analysis = row.analysis as DemandAnalysis;
  const parties = row.parties as IntakeParty[];

  const oursIdx = Number(formData.get("ours"));
  if (!Number.isInteger(oursIdx) || oursIdx < 0 || oursIdx >= parties.length) return { error: "Marca cuál de las partes es nuestro cliente." };
  const ours: IntakeParty = { ...parties[oursIdx], name: str(formData, `name_${oursIdx}`) || parties[oursIdx].name, idRaw: str(formData, `id_${oursIdx}`) || null };
  const others = parties.filter((_, i) => i !== oursIdx);

  /* ---- Cliente ---- */
  let clientId: number;
  const choice = str(formData, `client_${oursIdx}`);
  if (choice.startsWith("existing:")) {
    const existing = await getAccessibleClient(user, Number(choice.slice(9)));
    if (!existing) return { error: CLIENT_ACCESS_DENIED };
    clientId = existing.id;
  } else {
    if (ours.name.trim().length < 3) return { error: "Escribe el nombre del cliente." };
    const ident = ours.idRaw ? parseIdentification(ours.idRaw) : null;
    if (ours.idRaw && !ident) return { error: "La identificación del cliente no es una cédula válida: corrígela o déjala vacía para completarla después." };
    if (ident) {
      const [dup] = await db.select({ id: clients.id }).from(clients).where(eq(clients.taxId, ident.value)).limit(1);
      if (dup) {
        const visible = await getAccessibleClient(user, dup.id);
        return {
          error: visible
            ? `Ya existe un cliente con esa identificación: «${visible.name}». Elígelo en la lista de esa parte en lugar de crearlo de nuevo.`
            : "Ya existe un cliente con esa identificación, pero no tienes acceso a su ficha. Pide acceso a quien lo registró.",
        };
      }
    }
    const [created] = await db.transaction(async (tx) => {
      await stampSessionActor(tx);
      return tx
        .insert(clients)
        .values({
          type: ident?.idType === "cedula_juridica" ? "empresa" : "persona",
          name: ours.name.trim().slice(0, 250),
          idType: ident?.idType ?? null,
          taxId: ident?.value ?? null,
          visibility: "abierto",
          createdById: user.id,
        })
        .returning({ id: clients.id });
    });
    clientId = created.id;
  }
  const client = await getAccessibleClient(user, clientId);
  if (!client) return { error: CLIENT_ACCESS_DENIED };

  /* ---- Expediente ---- */
  let matterId: number;
  const matterChoice = str(formData, "matter");
  if (matterChoice.startsWith("existing:")) {
    const m = await getWritableMatter(user, Number(matterChoice.slice(9)));
    if (!m) return { error: ACCESS_DENIED };
    matterId = m.id;
  } else {
    // Si no tocó el título propuesto, se recalcula con la parte que marcó (la propuesta inicial supone que el cliente es el demandado).
    const typed = str(formData, "title");
    const title = typed === str(formData, "titleAuto") ? proposeMatterTitle(analysis, ours, others) : typed;
    if (title.length < 3) return { error: "El título del expediente es obligatorio (mínimo 3 caracteres)." };
    const areaRaw = str(formData, "area");
    const area: Area = (AREAS as readonly string[]).includes(areaRaw) ? (areaRaw as Area) : "otros";
    const responsibleId = intOrNull(formData, "responsibleId") ?? user.id;
    const [resp] = await db.select({ active: users.active }).from(users).where(eq(users.id, responsibleId));
    if (!resp?.active) return { error: "El responsable debe ser una persona activa." };
    const visibility = minimumMatterVisibility(client, "abierto");
    const created = await db.transaction(async (tx) => {
      await stampSessionActor(tx);
      const number = await nextMatterNumber(tx);
      const [m] = await tx
        .insert(matters)
        .values({
          number,
          title: title.slice(0, 250),
          clientId,
          area,
          responsibleId,
          court: optStr(formData, "court")?.slice(0, 250) ?? null,
          courtCaseNumber: optStr(formData, "courtCaseNumber")?.slice(0, 100) ?? null,
          opposingParty: others.map((o) => o.name).join(" y ").slice(0, 250) || null,
          visibility,
          openedAt: todayISO(),
        })
        .returning({ id: matters.id });
      if (visibility === "confidencial" && responsibleId !== user.id) await tx.insert(matterMembers).values({ matterId: m.id, userId: user.id, addedById: user.id });
      if (visibility !== "abierto") await logAccessChange(m.id, user.id, "visibilidad", `Visibilidad: ${describeVisibility(visibility)} (el cliente es confidencial)`, tx);
      return m;
    });
    matterId = created.id;
  }

  /* ---- Documento y análisis ---- */
  let documentId: number | null = null;
  if (row.storageKey && row.mimeType) {
    const [doc] = await db
      .insert(documents)
      .values({ matterId, name: row.name, category: "Demanda recibida", mimeType: row.mimeType, sizeBytes: row.sizeBytes ?? 0, storageKey: row.storageKey, uploadedById: user.id })
      .returning({ id: documents.id });
    documentId = doc.id;
    indexSoon([doc.id]);
  }
  const answering = ours.role === "demandado" && formData.get("contestar") !== null;
  let analysisId: number | null = null;
  if (answering) {
    const [a] = await db.transaction(async (tx) => {
      await stampSessionActor(tx);
      return tx
        .insert(demandAnalyses)
        .values({ matterId, documentId, sourceName: row.name, text: row.text, analysis, answers: { process: analysis.process }, createdById: user.id })
        .returning({ id: demandAnalyses.id });
    });
    analysisId = a.id;
  }
  // El archivo ya es del expediente: se borra solo la ficha de espera (no el archivo).
  await db.delete(demandIntakes).where(eq(demandIntakes.id, id));
  revalidatePath("/expedientes");
  revalidatePath("/clientes");
  revalidatePath(`/expedientes/${matterId}`, "layout");
  redirect(analysisId ? `/expedientes/${matterId}/contestar/${analysisId}` : `/expedientes/${matterId}?tab=documentos`);
}
