import { STAGES } from "./stages";

export type StepState = "hecha" | "actual" | "pendiente";

/** Estado de cada paso del proceso según la etapa actual. Sin etapa (o una desconocida), todos quedan pendientes. */
export function stageSteps(stage: string | null | undefined): { key: string; label: string; state: StepState }[] {
  const idx = STAGES.findIndex((s) => s.key === stage);
  return STAGES.map((s, i) => ({ key: s.key, label: s.label, state: idx < 0 ? "pendiente" : i < idx ? "hecha" : i === idx ? "actual" : "pendiente" }));
}

/** Avance de 0 a 1 (la etapa actual cuenta como mitad hecha), para una barra fina en las listas. */
export function stageProgress(stage: string | null | undefined): number {
  const idx = STAGES.findIndex((s) => s.key === stage);
  if (idx < 0) return 0;
  return Math.min(1, (idx + 0.5) / STAGES.length);
}

/** Iniciales para el avatar de quien lleva el caso: «Lucía Fernández» → «LF»; sin nombre, «?». */
export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}
