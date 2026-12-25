// Densidad de la interfaz: «cómoda» (por defecto) o «compacta» (más filas y menos aire, para quien trabaja con listas largas).
export const DENSITY_COOKIE = "densidad";
export type Density = "comoda" | "compacta";

export const normalizeDensity = (v: unknown): Density => (v === "compacta" ? "compacta" : "comoda");
export const toggleDensity = (d: Density): Density => (d === "compacta" ? "comoda" : "compacta");
export const densityLabel = (d: Density) => (d === "compacta" ? "Pasar a la vista cómoda" : "Pasar a la vista compacta");
