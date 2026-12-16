const CACHE_NAME = 'haven-public-v1'
const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/haven-mark.svg',
  '/haven-logo.svg',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
]
const PRIVATE_PATH =
  /^\/(?:api(?:\/|$)|admin(?:\/|$)|kitchen(?:\/|$)|checkout(?:\/|$)|track-order(?:\/|$)|account(?:\/|$)|rewards(?:\/|$)|gift(?:\/|$)|gift-order(?:\/|$)|group(?:\/|$)|group-order(?:\/|$)|reservations(?:\/|$)|feedback(?:\/|$)|payments?(?:\/|$))/
const PUBLIC_PATH =
  /^\/(?:$|menu(?:\/[^/]+){0,2}\/?$|moments(?:\/[^/]*)?\/?$|about\/?$|mission\/?$|vision\/?$|values\/?$|contact\/?$|faq\/?$|terms\/?$|privacy\/?$|delivery-pickup\/?$|packaging\/?$)/

async function cachePageAssets(cache, html) {
  const assetPaths = Array.from(
    html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/g),
    (match) => match[1],
  )
  await Promise.all(
    assetPaths.map(async (path) => {
      const url = new URL(path, self.location.origin)
      if (url.origin !== self.location.origin) return
      const response = await fetch(url)
      if (response.ok) await cache.put(url, response)
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      await cache.addAll(PRECACHE_URLS)
      const response = await fetch('/')
      if (!response.ok) throw new Error('Haven public app shell could not be cached.')
      const html = await response.clone().text()
      await cache.put('/', response)
      await cachePageAssets(cache, html)
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('haven-public-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return
  }

  if (request.mode === 'navigate' && url.pathname === '/offline.html') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        return (await cache.match('/offline.html')) || fetch(request)
      }),
    )
    return
  }

  if (PRIVATE_PATH.test(url.pathname)) {
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request).catch(() =>
          Response.redirect(`${self.location.origin}/offline.html?transaction=1`),
        ),
      )
    }
    return
  }

  if (request.mode === 'navigate') {
    if (!PUBLIC_PATH.test(url.pathname) || url.search) {
      event.respondWith(
        fetch(request).catch(() =>
          Response.redirect(`${self.location.origin}/offline.html?transaction=1`),
        ),
      )
      return
    }
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME)
          await cache.put(request, response.clone())
          await cachePageAssets(cache, await response.clone().text())
        }
        return response
      }).catch(async () => {
        const cache = await caches.open(CACHE_NAME)
        return (
          (await cache.match(request)) ||
          (await cache.match('/')) ||
          (await cache.match('/offline.html'))
        )
      }),
    )
    return
  }

  if (url.pathname.startsWith('/assets/') || PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME)
          await cache.put(request, response.clone())
        }
        return response
      }).catch(async () => {
        const cache = await caches.open(CACHE_NAME)
        return (await cache.match(request)) || Response.error()
      }),
    )
  }
})
