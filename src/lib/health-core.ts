/** Estado de salud de la app: reglas puras sobre los datos que reúne `health.ts`. */

export type HealthStatus = "ok" | "aviso" | "error";
export type HealthCheck = { key: string; label: string; status: HealthStatus; detail: string; fix?: string };

export type HealthFacts = {
  now: Date;
  dbOk: boolean;
  dbMs: number | null;
  storage: "local" | "s3";
  smtp: boolean;
  /** Hay un servidor de relevo (TURN) PROPIO configurado para las citas en video (si no, se usa uno público compartido). */
  turn: boolean;
  lastBackupAt: Date | null;
  backupCount: number;
  restoreTest: { ok: boolean; at: Date } | null;
  push: boolean;
  ocr: boolean;
  pendingDocs: number;
  production: boolean;
};

const DAY = 86_400_000;
const ago = (d: Date, now: Date) => {
  const h = Math.floor((now.getTime() - d.getTime()) / 3_600_000);
  return h < 1 ? "hace menos de una hora" : h < 48 ? `hace ${h} h` : `hace ${Math.floor(h / 24)} días`;
};

export function evaluateHealth(f: HealthFacts): HealthCheck[] {
  const out: HealthCheck[] = [];
  out.push(
    !f.dbOk
      ? { key: "base", label: "Base de datos", status: "error", detail: "No responde.", fix: "Revise el servicio de base de datos y la variable DATABASE_URL." }
      : (f.dbMs ?? 0) > 1500
        ? { key: "base", label: "Base de datos", status: "aviso", detail: `Responde, pero lento (${f.dbMs} ms).`, fix: "Si se repite, revise el plan de la base de datos." }
        : { key: "base", label: "Base de datos", status: "ok", detail: `Responde en ${f.dbMs} ms.` },
  );
  out.push(
    f.storage === "s3"
      ? { key: "almacenamiento", label: "Almacenamiento de archivos", status: "ok", detail: "Los documentos, grabaciones y copias están en almacenamiento externo (S3)." }
      : { key: "almacenamiento", label: "Almacenamiento de archivos", status: f.production ? "error" : "aviso", detail: "Los archivos están en el disco del servidor.", fix: f.production ? "En Render ese disco se pierde al reiniciar: configure S3 (S3_BUCKET y sus claves)." : "Está bien para pruebas; en producción configure S3." },
  );
  if (!f.lastBackupAt) out.push({ key: "respaldo", label: "Copia de seguridad", status: f.production ? "error" : "aviso", detail: "Todavía no hay ninguna copia.", fix: "Las copias se hacen solas cada día; revise «Seguridad › Copias de seguridad»." });
  else {
    const age = f.now.getTime() - f.lastBackupAt.getTime();
    out.push(age > 3 * DAY ? { key: "respaldo", label: "Copia de seguridad", status: "error", detail: `La última es de ${ago(f.lastBackupAt, f.now)}.`, fix: "Debería hacerse una por día: el servidor puede estar apagado o la copia falla." } : age > 36 * 3_600_000 ? { key: "respaldo", label: "Copia de seguridad", status: "aviso", detail: `La última es de ${ago(f.lastBackupAt, f.now)}.` } : { key: "respaldo", label: "Copia de seguridad", status: "ok", detail: `La última es de ${ago(f.lastBackupAt, f.now)} (hay ${f.backupCount}).` });
  }
  out.push(
    !f.restoreTest
      ? { key: "restauracion", label: "Restauración de prueba", status: "aviso", detail: "Aún no se ha probado restaurar una copia.", fix: "Pulse «Probar la restauración ahora» en Copias de seguridad." }
      : !f.restoreTest.ok
        ? { key: "restauracion", label: "Restauración de prueba", status: "error", detail: `La última prueba falló (${ago(f.restoreTest.at, f.now)}).`, fix: "Abra Copias de seguridad para ver el motivo." }
        : f.now.getTime() - f.restoreTest.at.getTime() > 10 * DAY
          ? { key: "restauracion", label: "Restauración de prueba", status: "aviso", detail: `La última prueba correcta es de ${ago(f.restoreTest.at, f.now)}; debería repetirse cada semana.` }
          : { key: "restauracion", label: "Restauración de prueba", status: "ok", detail: `Correcta ${ago(f.restoreTest.at, f.now)}.` },
  );
  out.push(f.smtp ? { key: "correo", label: "Correo (SMTP)", status: "ok", detail: "Configurado: salen los resúmenes, avisos y correos a clientes." } : { key: "correo", label: "Correo (SMTP)", status: "aviso", detail: "No está configurado: no salen resúmenes diarios, avisos por correo ni resúmenes de citas.", fix: "Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y MAIL_FROM en Render." });
  out.push(f.turn ? { key: "video", label: "Videollamadas (relevo TURN)", status: "ok", detail: "Hay un servidor de relevo propio: las citas conectan aunque cada persona esté en otra red." } : { key: "video", label: "Videollamadas (relevo TURN)", status: "aviso", detail: "Se usa un relevo público compartido: es gratuito, pero puede ser lento o dejar de funcionar sin aviso.", fix: "Configure VIDEO_ICE_SERVERS con un servicio TURN propio." });
  out.push(f.push ? { key: "push", label: "Avisos al teléfono", status: "ok", detail: "Activados en el servidor." } : { key: "push", label: "Avisos al teléfono", status: "aviso", detail: "Apagados: faltan las claves VAPID.", fix: "Configure VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY." });
  out.push(f.pendingDocs > 50 ? { key: "indice", label: "Lectura de documentos", status: "aviso", detail: `${f.pendingDocs} documentos esperan que se lea su texto para la búsqueda.`, fix: "Se leen solos de a poco; si la cifra no baja, revise el servidor." } : { key: "indice", label: "Lectura de documentos", status: "ok", detail: f.pendingDocs ? `${f.pendingDocs} por leer.` : "Todo al día." });
  out.push({ key: "ocr", label: "Lectura de escaneados (OCR)", status: "ok", detail: f.ocr ? "Activado: se lee el texto de fotos y PDF escaneados." : "Apagado (decisión de memoria): las fotos y escaneos no se buscan por su texto." });
  return out;
}

/** El peor estado de la lista. */
export function overallHealth(checks: HealthCheck[]): HealthStatus {
  return checks.some((c) => c.status === "error") ? "error" : checks.some((c) => c.status === "aviso") ? "aviso" : "ok";
}
