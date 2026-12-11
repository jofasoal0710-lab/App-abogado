import "server-only";
import { count, eq, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { assistantExamples, assistantFeedback, assistantSettings, assistantUnanswered, clients, users } from "@/db/schema";
import { normalize } from "./assistant-intent";
import { isLearnable, maskQuestion, SEED_VOCAB, train, typoFixer, weightOf, worthReviewing, type LearnableKind, type Model } from "./assistant-learning";
import { spanishWordCheck } from "./spellcheck";

let cached: { key: string; model: Model } | null = null;

/** El modelo entrenado con los ejemplos del despacho. Se reentrena solo cuando cambian los ejemplos. */
export async function getModel(): Promise<Model> {
  // La clave incluye la fecha del último cambio: corregir el tipo de un ejemplo no cambia ni cuántos hay ni su id.
  const [v] = await db.select({ n: count(), last: max(assistantExamples.id), at: max(assistantExamples.createdAt), kinds: sql<string>`coalesce(sum(length(${assistantExamples.kind}) * ${assistantExamples.id}), 0)` }).from(assistantExamples);
  const key = `${v?.n ?? 0}:${v?.last ?? 0}:${v?.at?.getTime() ?? 0}:${v?.kinds ?? 0}`;
  if (cached?.key === key) return cached.model;
  const rows = await db.select({ text: assistantExamples.text, kind: assistantExamples.kind, source: assistantExamples.source }).from(assistantExamples).limit(5000);
  const model = train(rows.filter((r) => isLearnable(r.kind)).map((r) => ({ text: r.text, kind: r.kind as LearnableKind, weight: weightOf(r.source) })));
  cached = { key, model };
  return model;
}

/** Enmascara una pregunta: además del diccionario, quita las palabras de nombres de clientes y del equipo. */
export async function maskForLearning(question: string): Promise<string> {
  const isWord = await spanishWordCheck();
  const names = new Set<string>();
  const [cs, us] = await Promise.all([db.select({ n: clients.name }).from(clients).limit(20000), db.select({ n: users.name }).from(users)]);
  for (const r of [...cs, ...us]) for (const w of normalize(r.n ?? "").split(/[^a-zñü]+/)) if (w.length > 2) names.add(w);
  return maskQuestion(question, (w) => SEED_VOCAB.has(w) || isWord(w), (w) => names.has(w) && !SEED_VOCAB.has(w), typoFixer(SEED_VOCAB, isWord));
}

/** Enmascarado rápido para clasificar (sin consultar nombres: no se guarda nada). */
export async function maskForClassify(question: string): Promise<string> {
  const isWord = await spanishWordCheck();
  return maskQuestion(question, (w) => SEED_VOCAB.has(w) || isWord(w), () => false, typoFixer(SEED_VOCAB, isWord));
}

export async function learningEnabled(): Promise<boolean> {
  const [s] = await db.select({ learn: assistantSettings.learn }).from(assistantSettings).where(eq(assistantSettings.id, 1));
  return s?.learn ?? true;
}

/** Guarda un ejemplo (si el aprendizaje está activo y la frase dice algo). Una frase igual se reemplaza. */
export async function learnExample(userId: number, question: string, kind: LearnableKind, source: "correccion" | "confirmado" | "etiquetado"): Promise<boolean> {
  if (!(await learningEnabled())) return false;
  const text = await maskForLearning(question);
  if (!worthReviewing(text)) return false;
  await db
    .insert(assistantExamples)
    .values({ text, kind, source, createdById: userId })
    .onConflictDoUpdate({ target: assistantExamples.text, set: { kind, source, createdById: userId, createdAt: new Date() } });
  // Si esa pregunta estaba en la cola de las que no entendió, ya queda resuelta.
  await db.update(assistantUnanswered).set({ status: "etiquetada", resolvedKind: kind }).where(eq(assistantUnanswered.text, text));
  return true;
}

/** Anota una pregunta que el asistente no entendió o dudó (enmascarada). Nunca falla la respuesta. */
export async function logUnanswered(question: string): Promise<void> {
  try {
    if (!(await learningEnabled())) return;
    const text = await maskForLearning(question);
    if (!worthReviewing(text)) return;
    await db
      .insert(assistantUnanswered)
      .values({ text })
      .onConflictDoUpdate({
        target: assistantUnanswered.text,
        // Si ya estaba resuelta y vuelve a fallar, se reabre; una descartada se queda descartada.
        set: { hits: sql`${assistantUnanswered.hits} + 1`, lastSeenAt: new Date(), status: sql`case when ${assistantUnanswered.status} = 'etiquetada' then 'pendiente' else ${assistantUnanswered.status} end` },
      });
  } catch {
    /* aprender es un extra: si falla, la respuesta sigue */
  }
}

export async function recordFeedback(userId: number, kind: string, via: string, helpful: boolean) {
  await db.insert(assistantFeedback).values({ userId, kind: kind.slice(0, 40), via: via.slice(0, 20), helpful });
}
