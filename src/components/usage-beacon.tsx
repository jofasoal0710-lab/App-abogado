"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Avisa al servidor de la pantalla visitada (solo la ruta). Nunca interrumpe: si falla, se ignora. */
export function reportUsage(path: string, error = false) {
  try {
    void fetch("/api/uso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, error }), keepalive: true }).catch(() => null);
  } catch {
    /* sin red o bloqueado: no pasa nada */
  }
}

export function UsageBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    reportUsage(pathname);
  }, [pathname]);
  return null;
}
