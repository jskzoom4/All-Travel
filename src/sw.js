// Keeps the app itself on the phone so it opens without internet. Trip data is kept by Firestore's own cache.
const C = 'app-__VERSION__', FONT = 'fonts', FILES = __FILES__;
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== FONT).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(FONT).then(async c => { const m = await c.match(e.request); if (m) return m; const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }));
    return;
  }
  // /__/ is Firebase's own sign-in and config; never answer it from here.
  if (u.origin !== location.origin || u.pathname.startsWith('/__/')) return;
  const key = e.request.mode === 'navigate' ? '/' : u.pathname;
  e.respondWith(caches.open(C).then(c => c.match(key)).then(m => m || fetch(e.request)));
});
