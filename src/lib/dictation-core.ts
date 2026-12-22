/** Une lo dictado al texto que ya hay, con un espacio entre ambos y sin duplicar espacios. */
export function appendDictation(current: string, heard: string): string {
  const add = heard.replace(/\s+/g, " ").trim();
  if (!add) return current;
  const base = current.replace(/\s+$/, "");
  if (!base) return add.charAt(0).toUpperCase() + add.slice(1);
  const needsCap = /[.!?]$/.test(base);
  return `${base} ${needsCap ? add.charAt(0).toUpperCase() + add.slice(1) : add}`;
}
