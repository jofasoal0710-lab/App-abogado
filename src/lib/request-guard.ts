/**
 * Identificadores que no caben en la base de datos (enteros de 32 bits). Con uno mayor en la dirección la
 * consulta falla y la pantalla termina en error 500, así que se rechaza antes de llegar a ella.
 */
const MAX_ID = 2_147_483_647;

/** Parámetros de la dirección que son un identificador. «q» y demás textos (cédulas, teléfonos) no se tocan. */
const ID_PARAMS = ["expediente", "cliente", "clienteDelCaso", "responsable", "usuario", "persona", "etiqueta", "e"];

const oversized = (s: string) => /^\d+$/.test(s) && Number(s) > MAX_ID;

export function hasOversizedId(pathname: string, params: URLSearchParams): boolean {
  return pathname.split("/").some(oversized) || ID_PARAMS.some((k) => params.getAll(k).some(oversized));
}
