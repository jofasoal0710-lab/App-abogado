import { serveInlineDocument } from "@/lib/doc-inline";
import { currentSignRequest, documentOf } from "@/lib/signature";

export const dynamic = "force-dynamic";

/** El documento que el cliente va a firmar, solo si su enlace es válido y puso la contraseña. Nada más se sirve. */
export async function GET() {
  const cur = await currentSignRequest();
  if (!cur || !cur.unlocked || cur.signed) return new Response("No autorizado", { status: 401, headers: { "Cache-Control": "no-store" } });
  const doc = await documentOf(cur.request);
  if (!doc) return new Response("No hay documento", { status: 404, headers: { "Cache-Control": "no-store" } });
  return serveInlineDocument(doc);
}
