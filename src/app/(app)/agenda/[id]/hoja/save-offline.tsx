"use client";

import { useEffect, useState } from "react";
import { OFFLINE_CACHE, OFFLINE_STORAGE_PREFIX, overflowSheets } from "@/lib/offline-sheets";

type State = { savedAt: string | null; busy: boolean; msg: { ok?: string; error?: string } | null };

/** «Guardar para usar sin conexión»: deja una copia de esta hoja en el teléfono (decisión de quien la guarda). */
export function SaveOffline({ eventId }: { eventId: number }) {
  const key = `${OFFLINE_STORAGE_PREFIX}${eventId}`;
  const [st, setSt] = useState<State>({ savedAt: null, busy: false, msg: null });
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    setSupported(typeof caches !== "undefined" && "serviceWorker" in navigator);
    try {
      const v = localStorage.getItem(key);
      if (v) setSt((s) => ({ ...s, savedAt: v }));
    } catch {
      // sin localStorage
    }
  }, [key]);

  async function save() {
    setSt((s) => ({ ...s, busy: true, msg: null }));
    try {
      const url = window.location.pathname;
      const res = await fetch(url, { credentials: "same-origin", headers: { "x-offline-save": "1" } });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) throw new Error("No se pudo descargar la hoja.");
      const cache = await caches.open(OFFLINE_CACHE);
      await cache.put(url, res);
      const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
      for (const old of overflowSheets(keys)) await cache.delete(old);
      const when = new Date().toLocaleString("es-CR", { dateStyle: "short", timeStyle: "short" });
      try {
        localStorage.setItem(key, when);
      } catch {
        // la copia sirve aunque no se pueda recordar la hora
      }
      setSt({ savedAt: when, busy: false, msg: { ok: "Listo: puedes abrir esta hoja sin conexión desde «Hoy» o desde la agenda." } });
    } catch (e) {
      setSt((s) => ({ ...s, busy: false, msg: { error: e instanceof Error ? e.message : "No se pudo guardar." } }));
    }
  }

  async function remove() {
    try {
      const cache = await caches.open(OFFLINE_CACHE);
      await cache.delete(window.location.pathname);
      localStorage.removeItem(key);
    } catch {
      // nada que quitar
    }
    setSt({ savedAt: null, busy: false, msg: { ok: "Se quitó del teléfono." } });
  }

  if (!supported) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="hoja-offline">
      <button type="button" className="btn-secondary btn-sm" onClick={save} disabled={st.busy} data-testid="guardar-offline">
        {st.busy ? "Guardando…" : st.savedAt ? "Actualizar la copia" : "Guardar para usar sin conexión"}
      </button>
      {st.savedAt && (
        <>
          <span className="text-xs text-ink-600" data-testid="offline-guardada">Guardada el {st.savedAt}</span>
          <button type="button" className="btn-ghost btn-sm" onClick={remove} data-testid="quitar-offline">Quitar del teléfono</button>
        </>
      )}
      {st.msg?.ok && <span role="status" className="text-xs font-medium text-emerald-700">{st.msg.ok}</span>}
      {st.msg?.error && <span role="alert" className="text-xs text-red-700">{st.msg.error}</span>}
    </div>
  );
}
