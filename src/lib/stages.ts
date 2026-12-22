/** Etapas del proceso para el tablero de expedientes. «Sin etapa» es no haber elegido ninguna. */
export const STAGES = [
  { key: "admision", label: "Admisión" },
  { key: "tramite", label: "Trámite" },
  { key: "prueba", label: "Prueba" },
  { key: "sentencia", label: "Sentencia" },
  { key: "recursos", label: "Recursos" },
  { key: "ejecucion", label: "Ejecución" },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];
export const isStage = (v: unknown): v is StageKey => typeof v === "string" && STAGES.some((s) => s.key === v);
export const stageLabel = (v: string | null | undefined) => STAGES.find((s) => s.key === v)?.label ?? "Sin etapa";
