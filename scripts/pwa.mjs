import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', dist))).sort().map(file => 'assets/' + file);
const shell = ['index.html', 'manifest.webmanifest', 'fit.svg', 'fit-192.png', 'fit-512.png', 'fit-maskable.png', 'demo-pasta.png', ...assets];
const checksum = createHash('sha256');
for (const name of shell) checksum.update(await readFile(new URL(name, dist)));
const version = checksum.digest('hex').slice(0, 16);

await writeFile(new URL('sw.js', dist), `
const scope = self.registration.scope;
const prefix = 'fit-app:' + new URL(scope).pathname + ':';
const cacheName = prefix + '${version}';
const assets = ${JSON.stringify(shell)}.map(name => new URL(name, scope).href);
const home = new URL('index.html', scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'FIT_ACTIVATE') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(home, { ignoreVary: true })).then(cached => cached || fetch(request)));
  } else if (assets.includes(request.url)) {
    // The allowlist only contains immutable build assets. Preview may vary on Origin, even though its bytes are identical.
    event.respondWith(caches.open(cacheName).then(cache => cache.match(request.url, { ignoreVary: true })).then(cached => cached || fetch(request)));
  }
});
`);
