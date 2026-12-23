/**
 * Aviso para los administradores: en producción con el disco del servidor (sin S3), los documentos y las grabaciones
 * se pierden cuando el servidor se reinicia o se vuelve a desplegar (p. ej. el plan gratuito de Render).
 * Se apaga con S3, o con `STORAGE_PERSISTENT=1` si el disco es persistente.
 */
export function ephemeralStorageWarning(env: Record<string, string | undefined> = process.env): string | null {
  if (env.NODE_ENV !== "production" || env.APP_ENV_LABEL || env.STORAGE_PERSISTENT === "1") return null;
  if (env.STORAGE_DRIVER === "s3") return null;
  return "Los documentos y las grabaciones se guardan en el disco del servidor y se pierden si se reinicia o se vuelve a publicar la app. Para uso real, configure el almacenamiento S3 (guía: DEPLOY-RENDER.md).";
}
