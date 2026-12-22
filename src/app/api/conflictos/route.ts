import { requireUser } from "@/lib/auth";
import { findConflicts } from "@/lib/conflicts";
import { consumeQuota } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Aviso mientras se escribe el formulario de un cliente o de un expediente: ¿hay conflicto de intereses? Solo avisa, no bloquea. */
export async function GET(req: Request) {
  const user = await requireUser();
  if (await consumeQuota(`conflictos|${user.id}`, 120, 5)) return Response.json({ conflicts: [] }, { status: 429 });
  const sp = new URL(req.url).searchParams;
  const name = (sp.get("nombre") ?? "").slice(0, 200);
  const taxId = (sp.get("cedula") ?? "").slice(0, 40);
  const opposing = (sp.get("contraparte") ?? "").slice(0, 250);
  const excludeClient = Number(sp.get("cliente")) || undefined;
  const excludeMatter = Number(sp.get("expediente")) || undefined;
  const ownClient = Number(sp.get("clienteDelCaso")) || undefined;
  const conflicts = [
    ...(name.trim().length >= 4 || taxId.replace(/\D/g, "").length >= 8 ? await findConflicts(user, { as: "client", name, taxId, excludeClientId: excludeClient }) : []),
    ...(opposing.trim().length >= 4 ? await findConflicts(user, { as: "opposing", opposingParty: opposing, excludeMatterId: excludeMatter, ownClientId: ownClient }) : []),
  ];
  return Response.json({ conflicts }, { headers: { "Cache-Control": "no-store" } });
}
