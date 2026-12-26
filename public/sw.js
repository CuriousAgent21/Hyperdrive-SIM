// public/sw.js - the offline helper ("service worker").
// 1. First visit WITH internet: it downloads every game file listed in precache.json into the browser's storage.
// 2. Every later visit: files come from that storage first, so the game works with no internet at all.
// 3. A new build has a new "version", so it downloads fresh files and deletes the old ones.
let CACHE = 'hyperdrive-offline';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('./precache.json', { cache: 'reload' });
    const { version, files } = await res.json();
    CACHE = `hyperdrive-${version}`;
    const cache = await caches.open(CACHE);
    await cache.addAll(files.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('hyperdrive-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    const hit = await caches.match(event.request, { ignoreSearch: true, ignoreVary: true });   // ?debug, ?tune and #play still find index.html
    if (hit) {
      // Safari asks for music in pieces ("Range"), so cut that piece out of the saved file.
      const range = /bytes=(\d+)-(\d*)/.exec(event.request.headers.get('range') || '');
      if (!range) return hit;
      const data = await hit.arrayBuffer();
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), data.byteLength - 1) : data.byteLength - 1;
      return new Response(data.slice(start, end + 1), { status: 206, headers: {
        'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Range': `bytes ${start}-${end}/${data.byteLength}`,
      } });
    }
    try { return await fetch(event.request); }
    catch (e) { if (event.request.mode === 'navigate') { const home = await caches.match('./'); if (home) return home; } throw e; }
  })());
});
