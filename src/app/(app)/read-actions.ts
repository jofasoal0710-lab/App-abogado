"use server";

import { z } from "zod";
import { getAccessibleClient, getAccessibleMatter } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { getWriteState } from "@/lib/matter-write";
import { logRead } from "@/lib/read-audit";

const schema = z.object({
  matterId: z.number().int().positive().optional(),
  clientId: z.number().int().positive().optional(),
  // Las descargas solo se registran en el servidor (ruta de descarga); aquí solo vistas de pantalla.
  kind: z.enum(["ficha", "factura", "cliente"]),
  detail: z.string().min(1).max(200),
});

/** Lo invoca la baliza de cliente cuando una pantalla se muestra de verdad. Solo registra si hay acceso. */
export async function recordReadAction(input: z.input<typeof schema>): Promise<void> {
  const user = await requireUser();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return;
  const { matterId, clientId, kind, detail } = parsed.data;
  // No se registra (ni se confirma nada) sobre lo que el usuario no puede ver.
  if (matterId !== undefined && !(await getAccessibleMatter(user, matterId))) return;
  if (matterId === undefined && clientId !== undefined && !(await getAccessibleClient(user, clientId))) return;
  await logRead(user, { matterId, clientId, kind, detail });
}

/**
 * La administración abrió el expediente de otra persona: queda en el registro de lecturas (una vez cada 10 minutos).
 * Se comprueba en el servidor que de verdad sea administración sobre un expediente ajeno.
 */
export async function recordSupervisionAction(matterId: number): Promise<void> {
  const user = await requireUser();
  if (!Number.isInteger(matterId) || matterId <= 0) return;
  const matter = await getAccessibleMatter(user, matterId);
  if (!matter || matter.responsibleId === null || matter.responsibleId === user.id) return;
  const st = await getWriteState(user, matter);
  if (!st.supervisorOnOthers) return;
  await logRead(user, { matterId, kind: "ficha", detail: `Administración abrió el expediente de ${st.owner?.name ?? "otra persona"}`, force: true });
}
