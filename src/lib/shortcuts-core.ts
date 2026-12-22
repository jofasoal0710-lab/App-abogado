/** Atajos de teclado: «g» y una letra para ir a una pantalla; «n» y una letra para crear algo; «?» para ver la lista. */
export const GO_KEYS: Record<string, { href: string; label: string }> = {
  p: { href: "/", label: "Panel" },
  e: { href: "/expedientes", label: "Expedientes" },
  t: { href: "/expedientes/tablero", label: "Tablero por etapa" },
  c: { href: "/clientes", label: "Clientes" },
  a: { href: "/agenda", label: "Control de plazos" },
  o: { href: "/hoy", label: "Hoy" },
  s: { href: "/semana", label: "Mi semana" },
  l: { href: "/pendientes", label: "Pendientes" },
  h: { href: "/horas", label: "Horas" },
  d: { href: "/documentos", label: "Documentos" },
  f: { href: "/facturas", label: "Facturas" },
  x: { href: "/papelera", label: "Papelera" },
};

/** Letra de «n» para cada entrada del menú «+ Nuevo» (por su identificador). */
export const NEW_KEYS: Record<string, string> = {
  "nuevo-plazo": "p",
  "nuevo-tarea": "t",
  "nuevo-audiencia": "a",
  "nuevo-horas": "h",
  "nuevo-expediente": "e",
  "nuevo-nota": "n",
  "nuevo-notificacion": "o",
};

/** ¿Está escribiendo la persona en un campo? Entonces los atajos no se activan. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true;
}
