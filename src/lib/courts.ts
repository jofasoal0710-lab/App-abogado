/**
 * Juzgados y tribunales de Costa Rica para el campo «Juzgado o tribunal».
 *
 * Es una lista de apoyo armada a mano (no viene del Poder Judicial): sirve para elegir rápido y evitar errores de escritura,
 * pero no todas las combinaciones materia + lugar existen como despacho propio, y la competencia territorial cambia. El campo
 * sigue siendo de texto libre: se puede escribir cualquier otro despacho. Los que el despacho ya usó en sus expedientes
 * se suman solos al listado (ver `courtOptions`).
 */

/** Despachos nacionales y órganos de alzada. */
const NACIONALES = [
  "Sala Constitucional",
  "Sala Primera de la Corte Suprema de Justicia",
  "Sala Segunda de la Corte Suprema de Justicia",
  "Sala Tercera de la Corte Suprema de Justicia",
  "Sala Cuarta de la Corte Suprema de Justicia",
  "Tribunal de Casación Penal",
  "Tribunal de Apelación de Sentencia Penal",
  "Tribunal de Apelación Civil y de Trabajo",
  "Tribunal de Apelación de lo Contencioso Administrativo",
  "Tribunal Contencioso Administrativo y Civil de Hacienda",
  "Tribunal de Apelación de Familia",
  "Tribunal de Apelación de Pensiones Alimentarias",
  "Tribunal de Apelación de Tránsito",
  "Tribunal Agrario",
  "Tribunal Notarial",
  "Tribunal Supremo de Elecciones",
  "Tribunal Registral Administrativo",
  "Tribunal Fiscal Administrativo",
  "Juzgado Notarial",
  "Juzgado Concursal",
  "Juzgado de Cobro de San José",
  "Juzgado Civil de Hacienda",
  "Juzgado de Trabajo de Menor Cuantía",
  "Juzgado Contravencional",
  "Juzgado de Tránsito",
  "Juzgado Penal Juvenil",
  "Juzgado de Ejecución de la Pena",
  "Juzgado de Violencia Doméstica",
  "Juzgado de Pensiones Alimentarias",
  "Juzgado de Familia",
  "Juzgado de Niñez y Adolescencia",
  "Juzgado Agrario",
  "Juzgado Civil",
  "Juzgado de Trabajo",
  "Juzgado de Cobro",
  "Fiscalía",
  "Ministerio Público",
  "Defensa Pública",
];

/** Circuitos y lugares donde hay despachos (se combinan con la materia). */
const LUGARES = [
  "I Circuito Judicial de San José",
  "II Circuito Judicial de San José",
  "Goicoechea",
  "Alajuela",
  "San Ramón",
  "San Carlos",
  "Atenas",
  "Grecia",
  "Cartago",
  "Turrialba",
  "Heredia",
  "Liberia",
  "Santa Cruz",
  "Nicoya",
  "Cañas",
  "Puntarenas",
  "Quepos",
  "Limón",
  "Guápiles",
  "Pérez Zeledón",
  "Corredores",
  "Golfito",
  "Osa",
  "Upala",
  "Los Chiles",
  "Sarapiquí",
  "Siquirres",
  "Talamanca",
  "Santa Ana",
  "Desamparados",
  "Pavas",
  "Hatillo",
  "Pococí",
];

const MATERIAS = ["Juzgado Civil", "Juzgado de Familia", "Juzgado de Trabajo", "Juzgado Penal", "Juzgado de Pensiones Alimentarias", "Juzgado Contravencional y de Menor Cuantía", "Juzgado Agrario", "Juzgado de Tránsito"];

/** Quita la tilde y pasa a minúsculas, para buscar «canas» y encontrar «Cañas». */
export function plain(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Lista base ordenada y sin repetidos. */
export const BASE_COURTS: string[] = [...new Set([...NACIONALES, ...MATERIAS.flatMap((m) => LUGARES.map((l) => `${m} de ${l}`))])].sort((a, b) => a.localeCompare(b, "es"));

/** Lista base más los despachos que el despacho de abogados ya escribió en sus expedientes (sin repetir por tildes ni mayúsculas). */
export function courtOptions(used: (string | null | undefined)[] = []): string[] {
  const seen = new Set(BASE_COURTS.map(plain));
  const extra: string[] = [];
  for (const raw of used) {
    const v = (raw ?? "").trim();
    if (!v || v.length > 250) continue;
    const k = plain(v);
    if (seen.has(k)) continue;
    seen.add(k);
    extra.push(v);
  }
  return [...extra.sort((a, b) => a.localeCompare(b, "es")), ...BASE_COURTS];
}

/** Opciones que contienen el texto escrito (sin tildes), para tests y para la ayuda. */
export function filterCourts(options: string[], text: string, max = 50): string[] {
  const q = plain(text);
  if (!q) return options.slice(0, max);
  return options.filter((o) => plain(o).includes(q)).slice(0, max);
}
