/*
 * Service worker de la app instalable. A propósito, NO guarda páginas ni datos (son privados): solo una
 * página «sin conexión» para cuando el móvil no tiene red. Todo lo demás va siempre a la red.
 */
const CACHE = "bufete-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  // Los marcos (p. ej. el expediente que se presenta en una cita en video) los carga el navegador directamente.
  if (event.request.mode !== "navigate" || event.request.destination === "iframe") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

// Avisos al teléfono (Web Push). El mensaje solo trae un título y una línea; al tocarlo se abre una ruta de la propia app.
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  const title = String(d.title || "Aviso del despacho").slice(0, 80);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: String(d.body || "").slice(0, 140),
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: String(d.tag || "aviso"),
      data: { url: typeof d.url === "string" && d.url.startsWith("/") && !d.url.startsWith("//") ? d.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c && c.url.startsWith(self.location.origin)) return c.navigate(url).then(() => c.focus());
      return self.clients.openWindow(url);
    }),
  );
});
