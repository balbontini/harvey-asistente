// Service worker de Harvey: permite instalar la app, muestra una pantalla
// sin conexión y recibe los avisos (Web Push). No guarda datos privados en caché.
const CACHE = "harvey-v3";
const OFFLINE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
  }
});

// ---------- Avisos ----------
self.addEventListener("push", (e) => {
  let datos = {};
  try {
    datos = e.data ? e.data.json() : {};
  } catch {
    datos = { cuerpo: e.data ? e.data.text() : "" };
  }
  const titulo = datos.titulo || "Harvey";
  // Avisa a Harvey abierto para que refresque el panel en vivo.
  self.clients.matchAll({ type: "window" }).then((vs) => vs.forEach((v) => v.postMessage({ tipo: "aviso", url: datos.url })));
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: datos.cuerpo || "",
      icon: "/pwa-icon/192",
      badge: "/pwa-icon/192",
      data: { url: datos.url || "/" },
      // Cada pedido es un aviso aparte; el resumen reemplaza al anterior.
      tag: datos.url && datos.url.includes("resumen") ? "resumen" : undefined,
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if (new URL(v.url).origin === self.location.origin) {
          return v.focus().then((f) => (f && "navigate" in f ? f.navigate(destino) : null));
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
