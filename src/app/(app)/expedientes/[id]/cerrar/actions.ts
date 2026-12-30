"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { documentRequests, matterNotes, matters } from "@/db/schema";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { str, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { asSessionActor } from "@/lib/data-audit";
import { formatDate, todayISO } from "@/lib/dates";
import { closingChecks, closingWarnings } from "@/lib/matter-closing";
import { BILLING_CHECKS, loadClosingFacts } from "@/lib/matter-closing-db";
import { can } from "@/lib/permissions";

export async function closeMatterAction(matterId: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const matter = await getWritableMatter(user, matterId);
  if (!matter) return { error: ACCESS_DENIED };
  if (matter.status === "cerrado" || matter.status === "archivado") return { error: "El expediente ya está cerrado." };

  const status = str(formData, "status") === "archivado" ? "archivado" : "cerrado";
  const outcome = str(formData, "outcome").slice(0, 2000);
  const letter = str(formData, "letter").slice(0, 10000);
  const saveLetter = formData.get("saveLetter") === "on";
  const closeRequests = formData.get("closeRequests") === "on";
  const force = formData.get("force") === "on";

  // Se vuelve a comprobar en el servidor: lo que vio la pantalla puede haber cambiado.
  const facts = await loadClosingFacts(matterId);
  const seesBilling = can(user, "facturacion.ver");
  const warnings = closingWarnings(closingChecks(facts)).filter(
    (c) => (seesBilling || !BILLING_CHECKS.has(c.key)) && !(c.key === "pedidos" && closeRequests),
  );
  if (warnings.length > 0 && !force) {
    return { error: `Quedan ${warnings.length} asuntos pendientes. Revísalos o marca «Cerrar de todos modos».` };
  }

  const today = todayISO();
  const lines = [
    `Expediente ${status === "archivado" ? "archivado" : "cerrado"} el ${formatDate(today)}.`,
    outcome ? `Resultado: ${outcome}` : null,
    warnings.length > 0 ? `Se cerró con pendientes: ${warnings.map((w) => w.title.toLowerCase()).join("; ")}.` : null,
  ].filter(Boolean);

  await asSessionActor(async (tx) => {
    await tx.update(matters).set({ status, closedAt: today }).where(eq(matters.id, matterId));
    if (closeRequests) {
      await tx
        .update(documentRequests)
        .set({ closedAt: new Date() })
        .where(and(eq(documentRequests.matterId, matterId), isNull(documentRequests.closedAt)));
    }
    await tx.insert(matterNotes).values({ matterId, authorId: user.id, body: lines.join("\n") });
    if (saveLetter && letter.trim().length > 10) {
      await tx.insert(matterNotes).values({ matterId, authorId: user.id, body: `Carta de cierre al cliente:\n\n${letter.trim()}` });
    }
  });
  revalidatePath("/expedientes");
  revalidatePath(`/expedientes/${matterId}`);
  redirect(`/expedientes/${matterId}?cerrado=1`);
}
