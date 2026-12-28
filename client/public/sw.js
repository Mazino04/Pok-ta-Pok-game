// Makes the game installable, and lets the menu and tutorial open without a connection.
// Always tries the network first, so players get new versions straight away.
const CACHE = 'pok';
addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(request);
      if (fresh.ok) e.waitUntil(cache.put(request, fresh.clone()));
      return fresh;
    } catch (error) {
      const saved = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      if (saved) return saved;
      throw error;
    }
  })());
});
