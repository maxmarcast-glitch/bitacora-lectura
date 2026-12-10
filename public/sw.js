// Service worker mínimo: guarda el shell y sirve de la red primero; sin red, el shell solo para navegaciones.
const CACHE = 'bitacora-shell-v2'
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  )
  self.clients.claim()
})

// Qué clave usar para guardar una respuesta, o null si no se guarda.
// Las navegaciones solo se guardan como "/" (la app es una sola página): cualquier otra ruta
// puede ser un error o una página de otro usuario servida por el hosting, y no debe quedar de shell.
function claveDeCache(req, url) {
  if (req.mode !== 'navigate') return req
  if (url.pathname === '/') return '/'
  if (url.pathname === '/index.html') return req
  return null
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  // Nunca se tocan la API propia ni lo que viene de otros orígenes (Neon Data API, auth, almacenamiento de fotos).
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        const clave = claveDeCache(req, url)
        if (clave && res.ok && res.type === 'basic' && !(req.mode === 'navigate' && res.redirected)) {
          const copia = res.clone()
          caches.open(CACHE).then((c) => c.put(clave, copia))
        }
        return res
      })
      .catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('/') : undefined))
        .then((r) => r || Response.error())),
  )
})
