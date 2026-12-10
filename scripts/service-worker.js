const VERSION = /* BUILD_VERSION */ null;
const ASSETS = /* BUILD_ASSETS */ [];
const PREFIX = 'luz-habana-shell-';
const CACHE = PREFIX + VERSION;
const STATIC = new Set(ASSETS);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    const route = url.pathname === '/' ? '/' : url.pathname.replace(/\/$/, '');
    event.respondWith(caches.open(CACHE).then(async cache => {
      if (STATIC.has(route)) {
        const saved = await cache.match(route);
        if (saved) return saved;
      }
      return fetch(event.request);
    }));
  } else if (STATIC.has(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) ?? fetch(event.request)));
  }
});
