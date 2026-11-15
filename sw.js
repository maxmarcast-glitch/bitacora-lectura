// Service worker: guarda la app en caché para que abra sin internet.
// Si cambiás algún archivo de la app, subí el número de versión para que el celu baje la nueva.
const VERSION = 'bitacora-lectura-v1';
const ARCHIVOS = ["./","./index.html","./manifest.webmanifest","./style.css","./app.js","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png"];
const FUENTES = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Primero internet (así recibís las actualizaciones); sin conexión o con conexión muy lenta, la copia guardada.
function redPrimero(req, clave) {
  const red = fetch(req).then(r => {
    if (r.ok && !r.redirected) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(clave || req, copia)); }
    return r;
  });
  const espera = new Promise(ok => setTimeout(ok, 4000));
  return Promise.race([red.catch(() => null), espera])
    .then(r => (r && r.ok) ? r : caches.match(clave || req).then(c => c || r || red));
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Tipografías de Google: se guardan la primera vez para que la app se vea igual sin internet
  if (FUENTES.includes(url.origin)) {
    e.respondWith(caches.match(e.request).then(c => c || fetch(e.request).then(r => {
      if (r.ok || r.type === 'opaque') { const copia = r.clone(); caches.open(VERSION).then(k => k.put(e.request, copia)); }
      return r;
    })));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(redPrimero(e.request, e.request.mode === 'navigate' ? './index.html' : null));
});
