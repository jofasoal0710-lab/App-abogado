"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { str } from "@/lib/actions";
import { consumeQuota } from "@/lib/rate-limit";
import { logSecurityEvent, requestMeta } from "@/lib/security-log";
import { checkSharePassword, currentShare, unlockProof } from "@/lib/video-share";
import { SHARE_PASSWORD_TRIES, SHARE_SESSION_SECONDS, SHARE_UNLOCK_COOKIE } from "@/lib/video-share-core";

export type UnlockState = { error?: string } | undefined;

/** El cliente escribe la contraseña que le dio el abogado. Los intentos se limitan por enlace y por dirección. */
export async function unlockAction(_prev: UnlockState, formData: FormData): Promise<UnlockState> {
  const s = await currentShare({ needUnlocked: false });
  if (!s) redirect("/grabacion/caducado");
  if (!s.share.passwordHash || s.unlocked) redirect("/grabacion");
  const { ip } = await requestMeta();
  const tooMany = (await consumeQuota(`rec:${s.share.id}`, SHARE_PASSWORD_TRIES, 15)) || (await consumeQuota(`rec-ip:${ip ?? "?"}`, SHARE_PASSWORD_TRIES * 3, 15));
  if (tooMany) return { error: "Demasiados intentos. Espera unos minutos o pide ayuda al despacho." };
  const ok = await checkSharePassword(str(formData, "password"), s.share.passwordHash);
  if (!ok) {
    await logSecurityEvent("video_grabacion_clave_mal", { ip, detail: `Enlace «${s.share.label}» (#${s.share.id})` });
    return { error: "La contraseña no es correcta. Revísala y vuelve a intentar." };
  }
  (await cookies()).set(SHARE_UNLOCK_COOKIE, unlockProof(s.share), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SHARE_SESSION_SECONDS });
  redirect("/grabacion");
}
