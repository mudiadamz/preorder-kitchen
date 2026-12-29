// Opens the app without internet. Each version keeps all its files in a cache of its own, so that a page never gets
// files of two versions. `npm run site` writes offline-files.js: { version, files }.
importScripts('offline-files.js');

const PREFIX = 'preorder-kitchen-';
const { version, files } = self.OFFLINE;
const CACHE = PREFIX + version;
const HOME = './'; // index.html, under the address people have

// All files or none: a version that is not whole is never installed.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(files.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function kept(request, isHome) {
  try {
    const cache = await caches.open(CACHE);
    const found = await cache.match(isHome ? HOME : request, { ignoreSearch: true, ignoreVary: true });
    if (found) return found;
  } catch {
    // The phone threw the cache away: the internet still has it.
  }
  return fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const { origin, pathname } = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== origin) return;
  event.respondWith(kept(request, [pathname, `${pathname}index.html`].includes(url.pathname)));
});

// A page that has just been opened asks for the newer version that waits. With another page open it stays: that one may
// have something half written in it. The answer says whether this version takes over now.
self.addEventListener('message', (event) => {
  if (event.data !== 'take-over') return;
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const alone = pages.length <= 1;
    event.ports[0].postMessage(alone);
    if (alone) await self.skipWaiting();
  })());
});
