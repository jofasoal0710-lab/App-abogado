// Revisión de código con las reglas oficiales de Next.js (incluye las de React y sus hooks).
//
// El proyecto compila con TypeScript 7, que typescript-eslint todavía no admite. El analizador de ESLint
// usa la API de TypeScript 6 (paquete «typescript6»), tal como recomienda el propio typescript-eslint;
// el compilador del proyecto sigue siendo TypeScript 7.
import Module from "node:module";

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  // En el proceso de ESLint nada necesita TypeScript 7: todo lo que pida «typescript» recibe la API 6.
  if (request === "typescript") request = "typescript6";
  return resolve.call(this, request, parent, ...rest);
};

const { default: nextVitals } = await import("eslint-config-next/core-web-vitals");
const { default: nextTs } = await import("eslint-config-next/typescript");

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Parámetros y valores que se ignoran a propósito llevan «_» delante (p. ej. el estado previo de useActionState).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "graphify-out/**", "qa-bug-hunt/**", "agente/suites/**", "drizzle/**", "public/**", "next-env.d.ts"],
  },
];

export default config;
