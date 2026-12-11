"use server";

import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { documentRequestItems, documentRequests, documents, matters } from "@/db/schema";
import { indexSoon } from "@/lib/document-index";
import { PORTAL_UPLOADS_PER_DAY } from "@/lib/document-requests";
import { checkIntakeFile, magicMatches } from "@/lib/intake";
import { getPortalSession } from "@/lib/portal";
import { PORTAL_COOKIE } from "@/lib/portal-core";
import { consumeQuota } from "@/lib/rate-limit";
import { deleteFile, saveServerFile } from "@/lib/storage";

/** Cierra la sesión del portal en este navegador (el enlace sigue valiendo hasta que caduque). */
export async function portalLogoutAction() {
  (await cookies()).delete(PORTAL_COOKIE);
  redirect("/portal/salida");
}

export type PortalUploadState = { error?: string; ok?: string } | undefined;

/**
 * El cliente sube un documento que el despacho le pidió. Solo vale para pedidos abiertos de SUS
 * expedientes compartidos; se comprueba el tipo real del archivo y hay un tope diario por enlace.
 */
export async function portalUploadAction(itemId: number, _prev: PortalUploadState, formData: FormData): Promise<PortalUploadState> {
  const s = await getPortalSession();
  if (!s) return { error: "Tu enlace caducó o fue revocado. Pide uno nuevo al despacho." };
  const [item] = await db
    .select({ id: documentRequestItems.id, label: documentRequestItems.label, received: documentRequestItems.receivedAt, matterId: matters.id })
    .from(documentRequestItems)
    .innerJoin(documentRequests, eq(documentRequests.id, documentRequestItems.requestId))
    .innerJoin(matters, eq(matters.id, documentRequests.matterId))
    .where(and(eq(documentRequestItems.id, itemId), isNull(documentRequests.closedAt), eq(matters.clientId, s.clientId), eq(matters.portalShared, true)))
    .limit(1);
  if (!item) return { error: "Este pedido ya no está disponible." };
  if (item.received) return { error: "Ese documento ya se recibió. Si quieres cambiarlo, comunícate con el despacho." };

  const f = formData.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Elige el archivo que quieres enviar." };
  const c = checkIntakeFile(f.name, f.size);
  if (!c.ok) return { error: c.error };
  const data = Buffer.from(await f.arrayBuffer());
  if (!magicMatches(c.mimeType, data.subarray(0, 16))) return { error: `«${c.name}» no parece ser un archivo del tipo que indica su nombre.` };
  if (await consumeQuota(`portal-upload|${s.linkId}`, PORTAL_UPLOADS_PER_DAY, 24 * 60)) {
    return { error: "Hoy ya se enviaron muchos archivos desde este enlace. Inténtalo mañana o comunícate con el despacho." };
  }

  let key: string | null = null;
  try {
    key = await saveServerFile(data, c.name, c.mimeType);
    const docId = await db.transaction(async (tx) => {
      // Se vuelve a comprobar dentro de la transacción: dos envíos a la vez no crean dos documentos.
      const [locked] = await tx.select({ received: documentRequestItems.receivedAt }).from(documentRequestItems).where(eq(documentRequestItems.id, item.id)).for("update");
      if (!locked || locked.received) return null;
      const [d] = await tx
        .insert(documents)
        .values({ matterId: item.matterId, name: c.name, category: "Aportado por el cliente", mimeType: c.mimeType, sizeBytes: data.length, storageKey: key!, portalShared: true, uploadedById: null })
        .returning({ id: documents.id });
      await tx.update(documentRequestItems).set({ documentId: d.id, receivedAt: new Date() }).where(eq(documentRequestItems.id, item.id));
      return d.id;
    });
    if (docId === null) {
      await deleteFile(key).catch(() => undefined);
      return { error: "Ese documento ya se recibió." };
    }
    indexSoon([docId]);
  } catch (err) {
    if (key) await deleteFile(key).catch(() => undefined);
    console.error("[portal] No se pudo guardar un documento del cliente:", err);
    return { error: "No se pudo enviar el archivo por un problema técnico. Inténtalo de nuevo en unos minutos." };
  }
  revalidatePath("/portal");
  return { ok: `Recibido: «${item.label}». Gracias.` };
}
