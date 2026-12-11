"use server";

import { answer, type AssistantAnswer } from "@/lib/assistant";
import { executeCommand, type ChatContext } from "@/lib/assistant-exec";
import { requireUser } from "@/lib/auth";
import { isLearnable } from "@/lib/assistant-learning";
import { learnExample, recordFeedback } from "@/lib/assistant-memory";

const MAX_PER_MINUTE = 30;
const recent = new Map<number, number[]>();

/** Pregunta al asistente. Solo con sesión y con un límite por persona. Las preguntas no se guardan; solo se aprende, enmascarada, la que la persona corrige o confirma. */
function cleanContext(ctx: unknown): ChatContext {
  const c = (ctx && typeof ctx === "object" ? ctx : {}) as Record<string, unknown>;
  return {
    matterId: Number.isInteger(c.matterId) && (c.matterId as number) > 0 ? (c.matterId as number) : undefined,
    matterNumber: typeof c.matterNumber === "string" && /^EXP-\d{4}-\d{4}$/.test(c.matterNumber) ? c.matterNumber : undefined,
  };
}

/** Ejecuta una orden que la persona confirmó en el chat. Se vuelve a validar todo (permisos incluidos). */
export async function executeAssistantAction(cmd: unknown): Promise<AssistantAnswer> {
  const user = await requireUser();
  try {
    return await executeCommand(user, cmd);
  } catch (e) {
    console.error("[asistente] ejecutar:", e);
    return { text: "No se pudo completar la acción. Inténtalo de nuevo o hazlo desde la pantalla correspondiente." };
  }
}

function tooMany(userId: number): boolean {
  const now = Date.now();
  const mine = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= MAX_PER_MINUTE) return true;
  recent.set(userId, [...mine, now]);
  return false;
}
const TOO_MANY = { text: "Demasiadas preguntas seguidas. Espera un minuto." };

export async function askAssistantAction(question: string, context?: unknown): Promise<AssistantAnswer> {
  const user = await requireUser();
  if (tooMany(user.id)) return TOO_MANY;
  const q = typeof question === "string" ? question.trim().slice(0, 500) : "";
  try {
    return await answer(user, q, cleanContext(context));
  } catch (e) {
    console.error("[asistente]", e);
    return { text: "No he podido consultar los datos ahora mismo. Inténtalo de nuevo." };
  }
}

/**
 * «No era eso: buscaba X». Responde de nuevo como ese tipo de pregunta y lo aprende (la pregunta se
 * guarda enmascarada, sin números ni nombres).
 */
export async function answerAsKindAction(question: string, kind: string, context?: unknown): Promise<AssistantAnswer> {
  const user = await requireUser();
  if (tooMany(user.id)) return TOO_MANY;
  const q = typeof question === "string" ? question.trim().slice(0, 500) : "";
  if (!q || !isLearnable(kind)) return { text: "No he entendido qué tipo de respuesta buscabas." };
  try {
    await learnExample(user.id, q, kind, "correccion").catch((e) => console.error("[asistente] aprender:", e));
    return await answer(user, q, cleanContext(context), { force: kind });
  } catch (e) {
    console.error("[asistente]", e);
    return { text: "No he podido consultar los datos ahora mismo. Inténtalo de nuevo." };
  }
}

/** 👍 / 👎 a una respuesta. Un 👍 a algo que dedujo el modelo refuerza lo aprendido. */
export async function rateAnswerAction(question: string, kind: string, via: string, helpful: boolean): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (typeof kind !== "string" || !/^[a-z_]{1,40}$/.test(kind) || !["reglas", "aprendido", "modelo"].includes(via) || typeof helpful !== "boolean") return { ok: false };
  try {
    await recordFeedback(user.id, kind, via, helpful);
    const q = typeof question === "string" ? question.trim().slice(0, 500) : "";
    if (helpful && via === "modelo" && q && isLearnable(kind)) await learnExample(user.id, q, kind, "confirmado");
    return { ok: true };
  } catch (e) {
    console.error("[asistente] valorar:", e);
    return { ok: false };
  }
}
