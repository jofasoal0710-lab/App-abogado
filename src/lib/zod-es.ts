/** Mensajes de zod en español para los campos que no definen el suyo (sin textos en inglés). */
import { z } from "zod";

z.config(z.locales.es());
z.config({
  customError: (iss) => {
    if (iss.code === "too_big" && iss.origin === "string") return `El texto es demasiado largo (máximo ${iss.maximum} caracteres)`;
    if (iss.code === "too_small" && iss.origin === "string") return `El texto es demasiado corto (mínimo ${iss.minimum} caracteres)`;
    if (iss.code === "invalid_type") return "Falta un dato o no es válido";
    if (iss.code === "invalid_format") return "El formato no es válido";
    return undefined;
  },
});
