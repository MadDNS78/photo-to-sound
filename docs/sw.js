const VERSION = 'soundscape-build-001-92eca9af3168';
const PREFIX = 'soundscape:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const shell = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './assets/mist-lake.jpg', './assets/hero-wave.svg', './assets/inter.woff2', './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png',
  './assets/piano-a3.wav', './assets/piano-a4.wav', './assets/cello-c3.wav', './assets/cello-g3.wav',
  './assets/harp-d4.wav', './assets/harp-a4.wav', './assets/pizz-g3.wav',
  './assets/bass-d.wav', './assets/bass-a.wav', './assets/cello-bow-g3.wav',
  './assets/cello-short-c3.wav', './assets/cello-short-g3.wav', './assets/cello-low-bow.wav', './assets/cello-tremolo.wav',
  './assets/piano-low-soft.wav', './assets/piano-low-firm.wav', './assets/piano-mid-firm.wav', './assets/pizz-c3.wav',
  './src/instruments.js', './src/music.js', './src/orchestra.js', './src/app.js', './src/engine.js', './src/audio.js', './src/pictures.js', './src/storage.js', './src/video.js'
];
const files = new Set(shell.map(path => new URL(path, self.registration.scope).href));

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
    return await cache.match(url.href) || fetch(request);
  })());
});
