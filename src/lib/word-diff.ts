/**
 * Comparación de dos textos por palabras (LCS). Lógica pura.
 * Para textos muy largos compara por líneas, y si aun así es demasiado, marca todo como cambiado.
 */
export type DiffPart = { type: "same" | "add" | "del"; text: string };

const MAX_CELLS = 4_000_000;

function tokenize(s: string): string[] {
  return s.split(/(\s+)/).filter((t) => t.length > 0);
}

function lcsDiff(a: string[], b: string[]): DiffPart[] {
  // Recorta prefijo y sufijo comunes para reducir la tabla.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head = a.slice(0, start);
  const tail = a.slice(endA);
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const n = A.length;
  const m = B.length;
  const mid: DiffPart[] = [];
  if (n * m > MAX_CELLS) return [];
  // dp[i][j] = LCS de A[i..] y B[j..]
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      mid.push({ type: "same", text: A[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      mid.push({ type: "del", text: A[i++] });
    } else {
      mid.push({ type: "add", text: B[j++] });
    }
  }
  while (i < n) mid.push({ type: "del", text: A[i++] });
  while (j < m) mid.push({ type: "add", text: B[j++] });
  return [...head.map((t) => ({ type: "same" as const, text: t })), ...mid, ...tail.map((t) => ({ type: "same" as const, text: t }))];
}

function merge(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.type === p.type) last.text += p.text;
    else out.push({ ...p });
  }
  return out;
}

/** Diferencias de `before` a `after`: «del» lo quitado, «add» lo agregado. */
export function diffWords(before: string, after: string): DiffPart[] {
  if (before === after) return before ? [{ type: "same", text: before }] : [];
  const a = tokenize(before);
  const b = tokenize(after);
  let parts = a.length * b.length <= MAX_CELLS ? lcsDiff(a, b) : [];
  if (parts.length === 0 && (a.length || b.length)) {
    // Texto largo: por líneas.
    const la = before.split(/(?<=\n)/);
    const lb = after.split(/(?<=\n)/);
    parts = la.length * lb.length <= MAX_CELLS ? lcsDiff(la, lb) : [];
    if (parts.length === 0) {
      parts = [
        ...(before ? [{ type: "del" as const, text: before }] : []),
        ...(after ? [{ type: "add" as const, text: after }] : []),
      ];
    }
  }
  return merge(parts);
}

export function diffStats(parts: DiffPart[]): { added: number; removed: number } {
  const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
  let added = 0;
  let removed = 0;
  for (const p of parts) {
    if (p.type === "add") added += count(p.text);
    else if (p.type === "del") removed += count(p.text);
  }
  return { added, removed };
}
