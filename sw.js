// Service worker sencillo: primero red (para que siempre tengas la última versión)
// y, si no hay conexión, usa lo que haya guardado.
const CACHE = "puntos-v2";
const SHELL = [
  "./",
  "index.html",
  "style.css",
  "logros.css",
  "app.js",
  "logros.js",
  "logros-reglas.js",
  "firebase-config.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const mio = url.origin === self.location.origin;
  const sdk = url.hostname === "www.gstatic.com";
  if (!mio && !sdk) return; // Firestore/Auth van directos a la red

  e.respondWith(
    fetch(req)
      .then((res) => {
        const copia = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copia));
        return res;
      })
      .catch(() => caches.match(req))
  );
});