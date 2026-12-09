const CACHE = 'luz-habana-BUILD_VERSION';
const SHELL = ['/', '/app.css', '/app.js', '/charts.js', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith('luz-habana-') && key !== CACHE
  ).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/')));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  } else if (url.pathname === '/api/circuitos') {
    event.respondWith(fetch(event.request).then(response => {
      if (!response.ok) throw new Error('Catálogo no disponible');
      const saved = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, saved)));
      return response;
    }).catch(async () => (await caches.match(event.request)) || Response.error()));
  }
});
