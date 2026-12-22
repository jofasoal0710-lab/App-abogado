/*
 * Service worker de la app instalable. A propósito, NO guarda páginas ni datos por su cuenta (son privados): solo una
 * página «sin conexión» y las hojas de audiencia que la persona guarda a propósito. Todo lo demás va siempre a la red.
 */
const CACHE = "bufete-offline-v1";
// Hojas de audiencia que la persona decidió guardar en el teléfono (ver src/lib/offline-sheets.ts).
const SHEETS = "bufete-hojas-v1";
const SHEET_PATH = /^\/agenda\/\d+\/hoja\/?$/;
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHEETS).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  // Los marcos (p. ej. el expediente que se presenta en una cita en video) los carga el navegador directamente.
  if (event.request.mode !== "navigate" || event.request.destination === "iframe") return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const url = new URL(event.request.url);
      if (url.origin === self.location.origin && SHEET_PATH.test(url.pathname)) {
        const saved = await caches.open(SHEETS).then((c) => c.match(url.pathname));
        if (saved) {
          const html = await saved.text();
          // El aviso lo pone un script al final y se cuelga de <html>, fuera de lo que React maneja, para que la
          // hidratación de la copia no lo borre. Si algo lo quita, se vuelve a poner.
          const script =
            "<script>(function(){function a(){if(document.getElementById('sin-conexion'))return;var d=document.createElement('div');d.id='sin-conexion';d.setAttribute('role','status');" +
            "d.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#fef3c7;color:#78350f;padding:10px 12px;font:14px system-ui,sans-serif;text-align:center;border-top:1px solid #d97706';" +
            "d.textContent='Sin conexión: estás viendo la copia guardada de esta hoja. Solo lectura.';document.documentElement.appendChild(d)}a();setInterval(a,800)})()</script>";
          const withBanner = html.includes("</body>") ? html.replace("</body>", script + "</body>") : html + script;
          return new Response(withBanner, { headers: { "content-type": "text/html; charset=utf-8" } });
        }
      }
      return caches.match(OFFLINE);
    }),
  );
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
