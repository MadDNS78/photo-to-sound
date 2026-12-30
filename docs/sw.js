const VERSION = 'soundscape-build-001-c3e9f31c160b';
const PREFIX = 'soundscape:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const shell = [
  './', './index.html', './listen.html', './listen.css',
  './src/listen.js', './src/dust.js', './src/cinema.js', './src/silhouette.js', './src/shape.js', './src/styles.js', './src/film.js', './src/profiles.js', './src/scan-view.js', './src/scan.js', './src/share.js', './style.css', './manifest.webmanifest',
  './assets/mist-lake.jpg', './assets/hero-wave.svg', './assets/inter.woff2', './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png',
  './assets/piano-a3.wav', './assets/piano-a4.wav', './assets/cello-c3.wav', './assets/cello-g3.wav',
  './assets/harp-d4.wav', './assets/harp-a4.wav', './assets/pizz-g3.wav',
  './assets/bass-d.wav', './assets/bass-a.wav', './assets/cello-bow-g3.wav',
  './assets/cello-short-c3.wav', './assets/cello-short-g3.wav', './assets/cello-low-bow.wav', './assets/cello-tremolo.wav',
  './assets/piano-low-soft.wav', './assets/piano-low-firm.wav', './assets/piano-mid-firm.wav', './assets/pizz-c3.wav',
  './assets/warm-piano-cs2-v1.wav', './assets/warm-piano-cs2-v2.wav', './assets/warm-piano-f2-v1.wav',
  './assets/warm-piano-f2-v2.wav', './assets/warm-piano-a2-v1.wav', './assets/warm-piano-a2-v2.wav',
  './assets/warm-piano-cs3-v1.wav', './assets/warm-piano-cs3-v2.wav', './assets/warm-piano-f3-v1.wav',
  './assets/warm-piano-f3-v2.wav', './assets/warm-piano-a3-v1.wav', './assets/warm-piano-a3-v2.wav',
  './assets/drift-cello-d2-v1.wav', './assets/drift-cello-d2-v3.wav', './assets/drift-cello-a2-v1.wav',
  './assets/drift-cello-a2-v3.wav', './assets/drift-cello-c3-v1.wav', './assets/drift-cello-c3-v3.wav',
  './assets/drift-cello-e3-v1.wav', './assets/drift-cello-e3-v3.wav', './assets/drift-cello-g3-v1.wav',
  './assets/drift-cello-g3-v3.wav', './assets/drift-tremolo-a2.wav', './assets/drift-tremolo-c3.wav',
  './assets/drift-tremolo-g3.wav', './assets/raw-cello-b1-v1-1.wav', './assets/raw-cello-b1-v1-2.wav',
  './assets/raw-cello-b1-v2-1.wav', './assets/raw-cello-b1-v2-2.wav', './assets/raw-cello-f2-v1-1.wav',
  './assets/raw-cello-f2-v1-2.wav', './assets/raw-cello-f2-v2-1.wav', './assets/raw-cello-f2-v2-2.wav',
  './assets/raw-cello-a2-v1-1.wav', './assets/raw-cello-a2-v1-2.wav', './assets/raw-cello-a2-v2-1.wav',
  './assets/raw-cello-a2-v2-2.wav', './assets/raw-cello-c3-v1-1.wav', './assets/raw-cello-c3-v1-2.wav',
  './assets/raw-cello-c3-v2-1.wav', './assets/raw-cello-c3-v2-2.wav', './assets/raw-cello-e3-v1-1.wav',
  './assets/raw-cello-e3-v1-2.wav', './assets/raw-cello-e3-v2-1.wav', './assets/raw-cello-e3-v2-2.wav',
  './assets/contrabass-bow-d2.wav', './assets/contrabass-bow-a2.wav', './assets/clarinet-d3.wav',
  './assets/clarinet-bb3.wav', './assets/clarinet-d4.wav', './assets/clarinet-f4.wav', './assets/clarinet-bb4.wav',
  './assets/drift-flute-c4.wav', './assets/drift-flute-e4.wav', './assets/drift-flute-a4.wav',
  './assets/example-lake-thumb.webp', './assets/example-lake-contour.json',
  './src/instruments.js', './src/music.js', './src/orchestra.js', './src/app.js', './src/engine.js', './src/audio.js', './src/controls.js', './src/pictures.js', './src/storage.js', './src/video.js'
];
const examplePhoto = new URL('./assets/example-lake.jpg', self.registration.scope).href;
const files = new Set(shell.map(path => new URL(path, self.registration.scope).href));
files.add(examplePhoto);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const versions = await caches.keys();
    await Promise.all(versions.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate') url.search = '';
  if (request.method !== 'GET' || !files.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (VERSION === 'soundscape-build-001-v1') {
      try { return await fetch(request); } catch { /* Use the installed shell offline. */ }
    }
    const cached = await cache.match(url.href);
    if (cached) return cached;
    const response = await fetch(request);
    if (url.href === examplePhoto && response.ok) await cache.put(url.href, response.clone()).catch(() => {});
    return response;
  })());
});
