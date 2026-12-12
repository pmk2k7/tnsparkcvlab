/*
 * Offline shell for TN SPARK CV Lab (PWA step 5).
 *
 * Strategy
 *  - navigations: network first (so a redeploy shows up at once), cached shell offline
 *  - same-origin assets: cache first (Vite fingerprints filenames, so stale entries are harmless)
 *  - cross-origin (TF.js CDN, Teachable Machine, MediaPipe) and heavy model/video
 *    files: never cached — they are big and must always reflect the network
 */
const CACHE = 'cvlab-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/cvlab.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

const isHeavy = (url) =>
  url.pathname.includes('/models/') ||
  url.pathname.includes('/sample_image/') ||
  url.pathname.includes('/sample_video/');

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isHeavy(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html'))),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
