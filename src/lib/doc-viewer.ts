import "server-only";
import { extensionOf } from "./file-types";

/**
 * Qué documentos se pueden ver dentro de la app y cómo:
 *  - pdf: en el visor del navegador (marco de la propia app).
 *  - image: png, jpg, gif, webp (nunca SVG, que puede llevar código).
 *  - word: .docx convertido a HTML en el servidor y limpiado (sin scripts, enlaces solo http/https/mailto).
 *  - text: .txt y .csv como texto plano.
 *  - oldword: .doc (Word 97-2003) y .rtf, leídos en el servidor y mostrados como texto (sin formato).
 * El resto (xls, msg…) se descarga.
 */
export type ViewKind = "pdf" | "image" | "word" | "oldword" | "text" | "video" | null;
export const MAX_VIEW_BYTES = 25 * 1024 * 1024;

export function viewKind(name: string): ViewKind {
  const ext = extensionOf(name);
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  if (ext === "docx") return "word";
  if (ext === "doc" || ext === "rtf") return "oldword";
  if (ext === "txt" || ext === "csv") return "text";
  // Grabaciones de las citas en video (las genera la app; no se admiten como subida manual).
  if (ext === "webm" || ext === "mp4") return "video";
  return null;
}

/** El contenido es realmente del tipo que dice la extensión (firma de los primeros bytes). */
export function matchesSignature(
  kind: ViewKind,
  name: string,
  data: Buffer,
): boolean {
  const ext = extensionOf(name);
  const head = data.subarray(0, 12);
  if (kind === "pdf") return head.subarray(0, 5).toString("latin1") === "%PDF-";
  if (kind === "word") return head[0] === 0x50 && head[1] === 0x4b; // ZIP (Office Open XML)
  // .doc real (OLE) o RTF (muchos «.doc» son RTF guardados con esa extensión).
  if (kind === "oldword")
    return (
      head.subarray(0, 8).equals(OLE_MAGIC) ||
      head.subarray(0, 5).toString("latin1") === "{\\rtf"
    );
  if (kind === "image") {
    if (ext === "png")
      return head
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (ext === "jpg" || ext === "jpeg")
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (ext === "gif") return head.subarray(0, 4).toString("latin1") === "GIF8";
    if (ext === "webp")
      return (
        head.subarray(0, 4).toString("latin1") === "RIFF" &&
        head.subarray(8, 12).toString("latin1") === "WEBP"
      );
    return false;
  }
  if (kind === "video") {
    if (ext === "webm") return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3; // EBML (Matroska/WebM)
    if (ext === "mp4") return head.subarray(4, 8).toString("latin1") === "ftyp";
    return false;
  }
  return kind === "text";
}

const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** Texto de un .doc (Word 97-2003) o RTF, sin programas externos. */
export async function oldWordToText(data: Buffer): Promise<string> {
  if (data.subarray(0, 5).toString("latin1") === "{\\rtf") {
    const { rtfToText } = await import("./doc-text");
    return rtfToText(data.toString("latin1"));
  }
  const WordExtractor = (await import("word-extractor")).default;
  const doc = await new WordExtractor().extract(data);
  return [
    doc.getHeaders?.({ includeFooters: false }) ?? "",
    doc.getBody(),
    doc.getFootnotes?.() ?? "",
  ]
    .map((t) => t.trim())
    .filter(Boolean)
    .join("\n\n");
}

export const INLINE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/** .docx → HTML limpio para mostrarlo dentro de la app. */
export async function docxToSafeHtml(data: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const sanitize = (await import("sanitize-html")).default;
  const { value } = await mammoth.convertToHtml({ buffer: data });
  return sanitize(value, {
    allowedTags: [
      "p",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "sup",
      "sub",
      "br",
      "ul",
      "ol",
      "li",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "a",
      "img",
      "blockquote",
    ],
    allowedAttributes: {
      a: ["href"],
      img: ["src", "alt"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["data"] },
    allowProtocolRelative: false,
    transformTags: {
      a: sanitize.simpleTransform("a", {
        rel: "noopener noreferrer nofollow",
        target: "_blank",
      }),
    },
  });
}
