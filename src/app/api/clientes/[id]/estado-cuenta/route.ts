import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { getAccessibleClient, invoiceAccessSql } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { formatDate, todayISO } from "@/lib/dates";
import { summarizeInvoice } from "@/lib/invoices";
import { loadAdjustments } from "@/lib/invoice-queries";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { logRead } from "@/lib/read-audit";
import { buildSimplePdf, pdfMoney } from "@/lib/simple-pdf";

export const dynamic = "force-dynamic";

/** Estado de cuenta del cliente en PDF: facturas emitidas, lo pagado y el saldo. Solo las facturas que el usuario puede ver. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  if (!can(user, "facturacion.ver")) return new Response("No tienes permiso para ver facturas.", { status: 403 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("No encontrado", { status: 404 });
  const client = await getAccessibleClient(user, id);
  if (!client) return new Response("No encontrado", { status: 404 });

  const today = todayISO();
  const ids = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.clientId, id), eq(invoices.kind, "factura"), ne(invoices.status, "borrador"), ne(invoices.status, "anulada"), invoiceAccessSql(user)));
  const rows = ids.length
    ? await db.query.invoices.findMany({
        where: inArray(invoices.id, ids.map((r) => r.id)),
        with: { items: true, payments: true },
        orderBy: asc(invoices.issueDate),
      })
    : [];
  const adjustments = await loadAdjustments(db, rows.map((r) => r.id));
  let total = 0;
  let paid = 0;
  let balance = 0;
  const tableRows = rows.map((inv) => {
    const s = summarizeInvoice(inv, today, adjustments.get(inv.id));
    total += s.netTotalCents;
    paid += s.paidCents;
    balance += s.outstandingCents;
    return [
      inv.number ?? "—",
      formatDate(inv.issueDate),
      inv.dueDate ? formatDate(inv.dueDate) : "—",
      pdfMoney(formatMoney(s.netTotalCents)),
      pdfMoney(formatMoney(s.paidCents)),
      pdfMoney(formatMoney(s.outstandingCents)),
      s.overdue ? "Vencida" : s.outstandingCents > 0 ? "Pendiente" : "Pagada",
    ];
  });

  const pdf = await buildSimplePdf({
    title: "Estado de cuenta",
    header: [config.firmName, ...(config.firmTaxId ? [`Céd. jurídica ${config.firmTaxId}`] : []), ...(config.firmAddress ? [config.firmAddress] : [])],
    blocks: [
      { kind: "paragraph", text: `Cliente: ${client.name}${client.taxId ? ` · Identificación ${client.taxId}` : ""}` },
      { kind: "paragraph", text: `Fecha de corte: ${formatDate(today)}`, muted: true },
      { kind: "spacer" },
      rows.length === 0
        ? { kind: "paragraph", text: "No hay facturas emitidas para este cliente." }
        : {
            kind: "table",
            columns: [
              { label: "Factura", width: 80 },
              { label: "Fecha", width: 62 },
              { label: "Vence", width: 62 },
              { label: "Total", width: 75, align: "right" },
              { label: "Pagado", width: 75, align: "right" },
              { label: "Saldo", width: 75, align: "right" },
              { label: "Estado", width: 65 },
            ],
            rows: tableRows,
            totalRow: ["Totales", "", "", pdfMoney(formatMoney(total)), pdfMoney(formatMoney(paid)), pdfMoney(formatMoney(balance)), ""],
          },
      { kind: "spacer" },
      {
        kind: "paragraph",
        text: balance > 0 ? `Saldo pendiente a la fecha: ${pdfMoney(formatMoney(balance))}.` : "No hay saldo pendiente a la fecha. Gracias.",
      },
    ],
    footer: `Estado de cuenta · ${client.name}`,
  });

  await logRead(user, { clientId: id, kind: "factura", detail: "Estado de cuenta (PDF)" });
  const safeName = client.name.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "cliente";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="estado-de-cuenta-${safeName}-${today}.pdf"`,
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
