import { parseMoneyToCents } from "./money";

/** Conciliación de cobros: lee un estado de cuenta en CSV y propone a qué factura corresponde cada depósito. Todo puro (sin base de datos). */

export type BankRow = { line: number; date: string; description: string; reference: string; amountCents: number };
export type ParsedStatement = { rows: BankRow[]; debitsSkipped: number; invalid: number; error?: string };

export const MAX_STATEMENT_BYTES = 1_000_000;
export const MAX_STATEMENT_ROWS = 2000;

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Parte una línea CSV con comillas (sin saltos de línea dentro de un campo). */
export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

function detectSeparator(lines: string[]): string {
  const sample = lines.slice(0, 12).join("\n");
  const counts = [";", "\t", ","].map((s) => [s, sample.split(s).length - 1] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts.sort((a, b) => b[1] - a[1])[0][0] : ",";
}

/** dd/mm/aaaa, dd-mm-aaaa, dd/mm/aa o aaaa-mm-dd → AAAA-MM-DD (o null si no es una fecha real). */
export function parseBankDate(raw: string): string | null {
  const s = raw.trim().slice(0, 10);
  let y: number, m: number, d: number;
  let mt = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else if ((mt = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) { d = +mt[1]; m = +mt[2]; y = mt[3].length === 2 ? 2000 + +mt[3] : +mt[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 2000 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type Cols = { date: number; desc: number; ref: number; credit: number; debit: number; amount: number };

function mapHeader(cells: string[]): Cols | null {
  const find = (re: RegExp) => cells.findIndex((c) => re.test(norm(c)));
  const cols: Cols = {
    date: find(/^fecha/),
    desc: find(/descripcion|detalle|concepto|movimiento|glosa/),
    ref: find(/referencia|documento|numero|no\.|boleta|comprobante/),
    credit: find(/credito|deposito|abono|ingreso/),
    debit: find(/debito|retiro|cargo|egreso/),
    amount: find(/^monto|^importe|^valor/),
  };
  return cols.date >= 0 && (cols.credit >= 0 || cols.amount >= 0) ? cols : null;
}

/** Lee el CSV del banco. Solo cuentan los depósitos (créditos); los retiros se omiten. */
export function parseBankCsv(text: string): ParsedStatement {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], debitsSkipped: 0, invalid: 0, error: "El archivo está vacío." };
  const sep = detectSeparator(lines);
  let head = -1;
  let cols: Cols | null = null;
  for (let i = 0; i < Math.min(lines.length, 30); i++) {
    cols = mapHeader(splitCsvLine(lines[i], sep));
    if (cols) { head = i; break; }
  }
  if (!cols) return { rows: [], debitsSkipped: 0, invalid: 0, error: "No encontré las columnas del estado de cuenta. Necesito una fila de títulos con «Fecha» y «Crédito» (o «Monto»)." };
  const rows: BankRow[] = [];
  let debitsSkipped = 0;
  let invalid = 0;
  for (let i = head + 1; i < lines.length; i++) {
    if (rows.length >= MAX_STATEMENT_ROWS) break;
    const cells = splitCsvLine(lines[i], sep);
    const date = parseBankDate(cells[cols.date] ?? "");
    if (!date) { if (cells.some((c) => c)) invalid++; continue; }
    let cents: number | null = null;
    if (cols.credit >= 0 && (cells[cols.credit] ?? "").trim()) cents = parseMoneyToCents(cells[cols.credit]);
    else if (cols.amount >= 0 && (cells[cols.amount] ?? "").trim()) cents = parseMoneyToCents(cells[cols.amount]);
    else if (cols.debit >= 0 && (cells[cols.debit] ?? "").trim()) { debitsSkipped++; continue; }
    if (cents === null) { invalid++; continue; }
    if (cents <= 0) { debitsSkipped++; continue; }
    rows.push({ line: i + 1, date, description: (cells[cols.desc] ?? "").slice(0, 200), reference: (cells[cols.ref] ?? "").slice(0, 80), amountCents: cents });
  }
  return { rows, debitsSkipped, invalid };
}

export type OpenInvoice = { id: number; number: string; clientName: string; outstandingCents: number };
export type Proposal = { row: BankRow; invoiceId: number | null; invoiceNumber?: string; clientName?: string; confidence: "alta" | "media" | "ninguna"; reason: string };

const digits = (s: string) => s.replace(/\D/g, "");
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !["sociedad", "anonima", "limitada", "srl", "sa", "los", "las", "del", "por"].includes(t));

/** El número de factura (por ejemplo «F-2026-0007» → «20260007») aparece en la descripción o la referencia. */
function mentionsNumber(row: BankRow, number: string): boolean {
  const n = digits(number);
  return n.length >= 4 && digits(`${row.description} ${row.reference}`).includes(n);
}
function mentionsClient(row: BankRow, name: string): boolean {
  const have = new Set(tokens(`${row.description} ${row.reference}`));
  const want = tokens(name);
  return want.length > 0 && want.filter((t) => have.has(t)).length >= Math.min(2, want.length);
}

/**
 * A cada depósito le busca una factura con ese saldo exacto. «Alta»: además lo confirma el número de factura o el nombre del cliente.
 * «Media»: solo coincide el monto y es la única factura con ese saldo. Si varias facturas tienen el mismo saldo y nada más las distingue, no se propone ninguna.
 * Una factura no se asigna a dos depósitos.
 */
export function matchPayments(rows: BankRow[], invoices: OpenInvoice[]): Proposal[] {
  const used = new Set<number>();
  const out: Proposal[] = [];
  const scored = rows.map((row) => {
    const same = invoices.filter((i) => i.outstandingCents === row.amountCents);
    const byNumber = same.filter((i) => mentionsNumber(row, i.number));
    const byClient = same.filter((i) => mentionsClient(row, i.clientName));
    return { row, same, byNumber, byClient };
  });
  // Primero los que tienen una pista clara, para que no se los quite uno ambiguo.
  scored.sort((a, b) => (b.byNumber.length + b.byClient.length > 0 ? 1 : 0) - (a.byNumber.length + a.byClient.length > 0 ? 1 : 0));
  for (const { row, same, byNumber, byClient } of scored) {
    const free = (l: OpenInvoice[]) => l.filter((i) => !used.has(i.id));
    let pick: OpenInvoice | null = null;
    let confidence: Proposal["confidence"] = "ninguna";
    let reason = "No hay una factura con ese saldo.";
    const n = free(byNumber);
    const c = free(byClient);
    const s = free(same);
    if (n.length === 1) { pick = n[0]; confidence = "alta"; reason = "El monto y el número de factura coinciden."; }
    else if (c.length === 1) { pick = c[0]; confidence = "alta"; reason = "El monto y el nombre del cliente coinciden."; }
    else if (s.length === 1 && same.length === 1) { pick = s[0]; confidence = "media"; reason = "Solo coincide el monto (es la única factura con ese saldo)."; }
    else if (same.length > 1) reason = "Varias facturas tienen ese saldo y nada las distingue: regístrelo a mano.";
    if (pick) used.add(pick.id);
    out.push({ row, invoiceId: pick?.id ?? null, invoiceNumber: pick?.number, clientName: pick?.clientName, confidence, reason });
  }
  return out.sort((a, b) => a.row.line - b.row.line);
}

/** Texto con el que se guarda la referencia de un cobro conciliado (el mismo para analizar y para registrar). */
export function bankPaymentReference(reference: string): string {
  return `Conciliación bancaria: ${String(reference ?? "").trim().slice(0, 150) || "sin referencia"}`;
}

export type ExistingPayment = { invoiceId: number; amountCents: number; paidAt: string; reference: string | null };

/** ¿Ya hay un cobro igual (misma factura, monto, fecha y referencia)? Evita registrar dos veces el mismo depósito al volver a subir el archivo. */
export function isAlreadyRegistered(existing: ExistingPayment[], p: { invoiceId: number; amountCents: number; date: string; reference: string }): boolean {
  const ref = bankPaymentReference(p.reference);
  return existing.some((e) => e.invoiceId === p.invoiceId && e.amountCents === p.amountCents && e.paidAt === p.date && e.reference === ref);
}
