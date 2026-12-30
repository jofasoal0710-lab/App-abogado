import JSZip from "jszip";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, documents, matterNotes, users, writings } from "@/db/schema";
import { getAccessibleMatter } from "@/lib/access";
import { WRITE_DENIED, getWritableMatter } from "@/lib/matter-write";
import { getCurrentUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { getTemplate } from "@/lib/forms/templates";
import { TIMELINE_KINDS } from "@/lib/matter-timeline";
import { loadTimelineItems } from "@/lib/matter-timeline-db";
import { can } from "@/lib/permissions";
import { logRead } from "@/lib/read-audit";
import { buildSimplePdf } from "@/lib/simple-pdf";
import { readStoredFile } from "@/lib/storage";
import { writingPdf } from "@/lib/writing-export";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Tope del ZIP: los documentos que no caben se listan en LEAME.txt en vez de incluirse. */
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

function safeName(s: string, max = 80): string {
  const clean = s
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+|[.\s-]+$/g, "")
    .slice(0, max);
  return clean || "archivo";
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name.toLowerCase())) {
    used.add(name.toLowerCase());
    return name;
  }
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; ; i++) {
    const n = `${base} (${i})${ext}`;
    if (!used.has(n.toLowerCase())) {
      used.add(n.toLowerCase());
      return n;
    }
  }
}

/** Expediente completo en un ZIP: documentos, escritos (PDF), notas y la línea de tiempo (PDF). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("No encontrado", { status: 404 });
  const matter = await getAccessibleMatter(user, id);
  if (matter && !(await getWritableMatter(user, id))) return new Response(WRITE_DENIED, { status: 403 });
  if (!matter) return new Response("No encontrado", { status: 404 });

  const seesBilling = can(user, "facturacion.ver");
  const [client, docs, ws, notes, timeline] = await Promise.all([
    db.query.clients.findFirst({ where: eq(clients.id, matter.clientId), columns: { name: true } }),
    db.select({ id: documents.id, name: documents.name, storageKey: documents.storageKey, size: documents.sizeBytes, at: documents.createdAt }).from(documents).where(eq(documents.matterId, id)).orderBy(asc(documents.createdAt)),
    db.select().from(writings).where(eq(writings.matterId, id)).orderBy(asc(writings.createdAt)),
    db.select({ body: matterNotes.body, at: matterNotes.createdAt, author: users.name }).from(matterNotes).leftJoin(users, eq(users.id, matterNotes.authorId)).where(eq(matterNotes.matterId, id)).orderBy(desc(matterNotes.createdAt)),
    loadTimelineItems(id, `/expedientes/${id}`, seesBilling, 400),
  ]);

  const zip = new JSZip();
  const root = safeName(`${matter.number} ${matter.title}`, 100);
  const folder = zip.folder(root)!;
  const skipped: string[] = [];
  let total = 0;
  let docsIncluded = 0;

  // Documentos
  const docNames = new Set<string>();
  const docFolder = folder.folder("Documentos")!;
  for (const d of docs) {
    if (d.size > MAX_FILE_BYTES || total + d.size > MAX_TOTAL_BYTES) {
      skipped.push(`${d.name} (demasiado grande para el ZIP; descárgalo desde la app)`);
      continue;
    }
    const data = await readStoredFile(d.storageKey, MAX_FILE_BYTES).catch(() => null);
    if (!data) {
      skipped.push(`${d.name} (no se pudo leer el archivo)`);
      continue;
    }
    total += data.byteLength;
    docsIncluded++;
    docFolder.file(uniqueName(safeName(d.name, 120), docNames), data, { date: d.at });
  }

  // Escritos en PDF
  const wNames = new Set<string>();
  const wFolder = folder.folder("Escritos")!;
  for (const w of ws) {
    const tpl = getTemplate(w.templateKey);
    if (!tpl) {
      skipped.push(`Escrito «${w.title}» (plantilla no disponible)`);
      continue;
    }
    const pdf = await writingPdf(w.title, tpl.render(w.values));
    wFolder.file(uniqueName(`${safeName(w.title, 90)}.pdf`, wNames), pdf, { date: w.updatedAt });
  }

  // Notas
  const notesTxt = notes.length
    ? notes.map((n) => `— ${formatDateTime(n.at)}${n.author ? ` · ${n.author}` : ""}\n${n.body}\n`).join("\n")
    : "Este expediente no tiene notas.\n";
  folder.file("Notas.txt", `Notas del expediente ${matter.number} · ${matter.title}\n\n${notesTxt}`);

  // Línea de tiempo
  const sorted = [...timeline].sort((a, b) => b.at.getTime() - a.at.getTime());
  const timelinePdf = await buildSimplePdf({
    title: "Línea de tiempo del expediente",
    header: [config.firmName],
    blocks: [
      { kind: "paragraph", text: `${matter.number} · ${matter.title}` },
      { kind: "paragraph", text: `Cliente: ${client?.name ?? "—"} · Generado el ${formatDate(todayISO())} por ${user.name}`, muted: true },
      { kind: "spacer" },
      sorted.length === 0
        ? { kind: "paragraph", text: "Sin movimientos registrados." }
        : {
            kind: "table",
            columns: [
              { label: "Fecha", width: 70 },
              { label: "Tipo", width: 80 },
              { label: "Movimiento", width: 349 },
            ],
            rows: sorted.map((t) => [formatDate(t.at), TIMELINE_KINDS[t.kind], `${t.title}${t.detail ? ` — ${t.detail}` : ""}`]),
          },
    ],
    footer: matter.number,
  });
  folder.file("Linea de tiempo.pdf", timelinePdf);

  folder.file(
    "LEAME.txt",
    [
      `Expediente ${matter.number} · ${matter.title}`,
      `Cliente: ${client?.name ?? "—"}`,
      `Descargado el ${formatDateTime(new Date())} por ${user.name} (${config.firmName}).`,
      "",
      `Contenido: ${docsIncluded} documentos, ${ws.length} escritos en PDF, ${notes.length} notas y la línea de tiempo.`,
      ...(skipped.length ? ["", "No incluidos:", ...skipped.map((s) => `- ${s}`)] : []),
      "",
      "Contiene información confidencial del cliente. Guárdalo en un lugar seguro.",
    ].join("\n"),
  );

  const buf = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  await logRead(user, { matterId: id, kind: "documento", detail: `Descarga completa del expediente (ZIP, ${docs.length} documentos)` });
  const fileAscii = safeName(`${matter.number}`, 40).replace(/[^\w.-]+/g, "-");
  return new Response(Buffer.from(buf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="expediente-${fileAscii}.zip"`,
      "Content-Length": String(buf.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
