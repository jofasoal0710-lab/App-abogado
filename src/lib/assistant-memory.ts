import "server-only";
import { count, eq, max } from "drizzle-orm";
import { db } from "@/db";
import { assistantExamples, assistantFeedback, assistantSettings, clients, users } from "@/db/schema";
import { normalize } from "./assistant-intent";
import { features, isLearnable, maskQuestion, SEED_EXAMPLES, train, type LearnableKind, type Model } from "./assistant-learning";
import { spanishWordCheck } from "./spellcheck";

/** Vocabulario propio del asistente: palabras de los ejemplos aunque no estén en el diccionario. */
const SEED_VOCAB = new Set(Object.values(SEED_EXAMPLES).flatMap((xs) => xs.flatMap((x) => x.split(" "))));

let cached: { key: string; model: Model } | null = null;

/** El modelo entrenado con los ejemplos del despacho. Se reentrena solo cuando cambian los ejemplos. */
export async function getModel(): Promise<Model> {
  const [v] = await db.select({ n: count(), last: max(assistantExamples.id) }).from(assistantExamples);
  const key = `${v?.n ?? 0}:${v?.last ?? 0}`;
  if (cached?.key === key) return cached.model;
  const rows = await db.select({ text: assistantExamples.text, kind: assistantExamples.kind }).from(assistantExamples).limit(5000);
  const model = train(rows.filter((r) => isLearnable(r.kind)).map((r) => ({ text: r.text, kind: r.kind as LearnableKind })));
  cached = { key, model };
  return model;
}

/** Enmascara una pregunta: además del diccionario, quita las palabras de nombres de clientes y del equipo. */
export async function maskForLearning(question: string): Promise<string> {
  const isWord = await spanishWordCheck();
  const names = new Set<string>();
  const [cs, us] = await Promise.all([db.select({ n: clients.name }).from(clients).limit(20000), db.select({ n: users.name }).from(users)]);
  for (const r of [...cs, ...us]) for (const w of normalize(r.n ?? "").split(/[^a-zñü]+/)) if (w.length > 2) names.add(w);
  return maskQuestion(question, (w) => SEED_VOCAB.has(w) || isWord(w), (w) => names.has(w) && !SEED_VOCAB.has(w));
}

/** Enmascarado rápido para clasificar (sin consultar nombres: no se guarda nada). */
export async function maskForClassify(question: string): Promise<string> {
  const isWord = await spanishWordCheck();
  return maskQuestion(question, (w) => SEED_VOCAB.has(w) || isWord(w));
}

export async function learningEnabled(): Promise<boolean> {
  const [s] = await db.select({ learn: assistantSettings.learn }).from(assistantSettings).where(eq(assistantSettings.id, 1));
  return s?.learn ?? true;
}

/** Guarda un ejemplo (si el aprendizaje está activo y la frase dice algo). Una frase igual se reemplaza. */
export async function learnExample(userId: number, question: string, kind: LearnableKind, source: "correccion" | "confirmado"): Promise<boolean> {
  if (!(await learningEnabled())) return false;
  const text = await maskForLearning(question);
  if (features(text).filter((f) => !/^(num|expref)$/.test(f)).length === 0) return false;
  await db
    .insert(assistantExamples)
    .values({ text, kind, source, createdById: userId })
    .onConflictDoUpdate({ target: assistantExamples.text, set: { kind, source, createdById: userId, createdAt: new Date() } });
  return true;
}

export async function recordFeedback(userId: number, kind: string, via: string, helpful: boolean) {
  await db.insert(assistantFeedback).values({ userId, kind: kind.slice(0, 40), via: via.slice(0, 20), helpful });
}
