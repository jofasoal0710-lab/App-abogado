"use client";

import { useEffect, useState } from "react";

type St = "cargando" | "no_disponible" | "sin_soporte" | "bloqueado" | "apagado" | "encendido";

const b64ToBytes = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Activa o apaga los avisos al teléfono en este aparato. Pide el permiso del navegador solo cuando la persona lo toca. */
export function PushToggle() {
  const [st, setSt] = useState<St>("cargando");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return alive && setSt("sin_soporte");
      try {
        const r = await fetch("/api/push", { credentials: "same-origin" });
        const d = (await r.json()) as { enabled: boolean; endpoints: string[] };
        if (!d.enabled) return alive && setSt("no_disponible");
        if (Notification.permission === "denied") return alive && setSt("bloqueado");
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (alive) setSt(sub && d.endpoints.includes(sub.endpoint) ? "encendido" : "apagado");
      } catch {
        if (alive) setSt("no_disponible");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setSt(perm === "denied" ? "bloqueado" : "apagado");
        return setMsg(perm === "denied" ? "El navegador bloqueó los avisos. Actívalos en los permisos del sitio." : "No diste el permiso. Puedes intentarlo de nuevo cuando quieras.");
      }
      const info = (await (await fetch("/api/push", { credentials: "same-origin" })).json()) as { key: string | null };
      if (!info.key) return setMsg("Los avisos no están configurados en este despliegue.");
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(info.key) }));
      const j = sub.toJSON();
      const r = await fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, test: true }) });
      const out = (await r.json()) as { error?: string };
      if (!r.ok) return setMsg(out.error ?? "No se pudo activar.");
      setSt("encendido");
      setMsg("Listo. Te mandamos un aviso de prueba: si no te llega en un minuto, revisa que el navegador pueda mostrar avisos.");
    } catch {
      setMsg("No se pudo activar en este aparato.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setSt("apagado");
      setMsg("Avisos apagados en este aparato.");
    } catch {
      setMsg("No se pudo apagar.");
    } finally {
      setBusy(false);
    }
  }

  const text: Record<St, string> = {
    cargando: "Revisando…",
    no_disponible: "Los avisos al teléfono no están configurados en este despliegue.",
    sin_soporte: "Este navegador no permite avisos. En el iPhone, primero agrega la app a la pantalla de inicio.",
    bloqueado: "Los avisos están bloqueados en este navegador. Actívalos en los permisos del sitio.",
    apagado: "Recibe en este aparato: los plazos que vencen hoy, las audiencias y reuniones de la próxima hora, y cuando te mencionen en una nota.",
    encendido: "Los avisos están activos en este aparato.",
  };
  return (
    <div data-testid="avisos-telefono" data-estado={st}>
      <p className="text-sm text-ink-600">{text[st]}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {st === "apagado" && <button type="button" className="btn-primary btn-sm tap" onClick={turnOn} disabled={busy} data-testid="activar-avisos">{busy ? "Activando…" : "Activar avisos en este aparato"}</button>}
        {st === "encendido" && <button type="button" className="btn-secondary btn-sm tap" onClick={turnOff} disabled={busy} data-testid="apagar-avisos">{busy ? "Apagando…" : "Apagar en este aparato"}</button>}
        {msg && <span className="text-sm text-ink-700" role="status">{msg}</span>}
      </div>
      <p className="mt-2 text-xs text-ink-500">No se avisa de madrugada ni de noche (de 9 p. m. a 7 a. m.). El aviso trae solo un título, nunca el contenido del expediente.</p>
    </div>
  );
}
