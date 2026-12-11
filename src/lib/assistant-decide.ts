/**
 * Decisión del asistente sin base de datos: dada una pregunta, el modelo entrenado y la pregunta
 * enmascarada, dice qué intención se usa, cómo se decidió y qué opciones proponer si no está seguro.
 * La usan `answer()` (producción) y el banco de pruebas, así lo que se mide es lo que se ejecuta.
 */
import { isGreeting, normalize, parseIntent, type Intent } from "./assistant-intent";
import { classify, CONFIDENT, fixTypos, intentFromKind, learnableOf, recall, SUGGEST, type LearnableKind, type Model } from "./assistant-learning";

export type Decision = {
  intent: Intent;
  via: "reglas" | "aprendido" | "modelo";
  /** Tipos entre los que la persona puede elegir cuando el modelo no está seguro. */
  choices: { kind: LearnableKind; p: number }[];
  /** Probabilidad que dio el modelo al tipo elegido (solo cuando decidió el modelo). */
  p?: number;
};

// Solo se aceptan tipos sin nombres propios: así una errata corregida nunca cambia el nombre de un cliente.
const SIN_NOMBRES = new Set<string>(["plazos", "resumen", "expedientes_activos", "facturas_vencidas", "formularios", "notaria", "tarifa", "liquidacion"]);

export function decide(question: string, masked: string, model: Model, base: Intent = parseIntent(question), isWord?: (w: string) => boolean): Decision {
  let intent = base;
  // Si las reglas no entienden, se prueba otra vez con las erratas corregidas («plzaos de hoy»).
  // La corrección solo toca palabras desconocidas que se parecen a una sola palabra del asistente, así
  // que si cambia el sentido («facturas vensidas» → «vencidas») es porque había una errata.
  {
    const fixed = fixTypos(question, isWord);
    if (fixed !== normalize(question)) {
      const again = parseIntent(fixed);
      if (again.kind !== intent.kind && SIN_NOMBRES.has(again.kind)) intent = again;
    }
  }
  const greeting = intent.kind === "ayuda" && isGreeting(question);
  const remembered = recall(model, masked);
  if (remembered && remembered !== learnableOf(intent) && !greeting) {
    return { intent: intentFromKind(remembered, question), via: "aprendido", choices: [] };
  }
  if (intent.kind === "buscar" || (intent.kind === "ayuda" && !greeting)) {
    const guesses = classify(model, masked);
    const top = guesses[0];
    if (top && top.p >= CONFIDENT && top.kind !== "buscar") {
      intent = intentFromKind(top.kind, question);
      return { intent, via: "modelo", choices: [], p: top.p };
    }
    const choices = guesses.filter((g) => g.p >= SUGGEST && g.kind !== "buscar").slice(0, 3);
    return { intent, via: "reglas", choices };
  }
  return { intent, via: "reglas", choices: [] };
}
