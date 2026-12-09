/* Service worker de Parliamo!. Cachea el shell y el contenido versionado; nunca respuestas autenticadas ni /api/. */
const BUILD = '__BUILD_ID__'
const CACHE = `parliamo-${BUILD}`
const CORE = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(CORE)
      // Precarga los recursos hash del build leyendo index.html.
      try {
        const html = await (await fetch('./index.html', { cache: 'no-store' })).text()
        const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1])
        await cache.addAll(assets)
      } catch (_) {
        /* sin red durante la instalación: se cacheará al usarse */
      }
      // No se llama a skipWaiting aquí: la actualización se aplica cuando el usuario lo decide (tras guardar la sesión).
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k.startsWith('parliamo-') && k !== CACHE).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('/api/') || req.headers.has('authorization')) return // nunca cachear datos autenticados

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req)
          const cache = await caches.open(CACHE)
          cache.put('./index.html', fresh.clone())
          return fresh
        } catch (_) {
          return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error()
        }
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(req)
      if (cached) {
        if (!url.pathname.includes('/assets/')) {
          fetch(req).then((r) => r.ok && caches.open(CACHE).then((c) => c.put(req, r))).catch(() => {})
        }
        return cached
      }
      try {
        const res = await fetch(req)
        if (res.ok) {
          const cache = await caches.open(CACHE)
          cache.put(req, res.clone())
        }
        return res
      } catch (_) {
        return Response.error()
      }
    })(),
  )
})

// --- Avisos push (fase 2): el servidor envia {title, body, url, badge}. «Recibido» solo se confirma en el dispositivo real. ---
self.addEventListener('push', (event) => {
  let d = { title: 'Parliamo!', body: 'Tienes actividades pendientes', url: './#/siguiente', badge: 0 }
  try { if (event.data) d = { ...d, ...event.data.json() } } catch (_) { /* payload no JSON */ }
  event.waitUntil((async () => {
    await self.registration.showNotification(d.title, { body: d.body, icon: './icon-192.png', badge: './icon-192.png', tag: 'parliamo-slot', data: { url: d.url } })
    if (self.navigator && self.navigator.setAppBadge) { try { await self.navigator.setAppBadge(d.badge || undefined) } catch (_) { /* sin soporte */ } }
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || './#/siguiente', self.registration.scope).href
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) { if (c.url.startsWith(self.registration.scope)) { await c.navigate(target); return c.focus() } }
    return self.clients.openWindow(target)
  })())
})
