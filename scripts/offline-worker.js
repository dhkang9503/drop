const cacheName = 'BUILD_CACHE'
const shell = BUILD_SHELL
// Static hosts can redirect /index.html to /. Cache the direct navigation response.
const entryPath = '/'
const assets = new Set(shell.filter(path => path.startsWith('/assets/') || path === '/drop.svg'))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(shell.map(path =>
      new Request(path, { cache: path === entryPath ? 'no-store' : 'reload' }),
    )))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('drop-') && key !== cacheName).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (event.request.mode === 'navigate') {
    // Cache only the game entry point. Keep diagnostics and other routes network-owned.
    if (url.pathname !== '/' && url.pathname !== '/index.html') return
    event.respondWith(fetch(event.request, { cache: 'no-store' }).then(async response => {
      if (response.ok || response.type === 'opaqueredirect') return response
      const cache = await caches.open(cacheName)
      return await cache.match(entryPath) ?? response
    }).catch(async () => {
      const cache = await caches.open(cacheName)
      return await cache.match(entryPath) ?? Response.error()
    }))
  } else if (assets.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(url.pathname)).then(entry => entry ?? fetch(event.request)))
  }
})
