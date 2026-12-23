// Fuel service worker: its own cache and scope (fuel/ only). Opens instantly from the phone's copy, updates on the next open.
const FUEL_VERSION = '3.2';
const VERSION = 'fuel-v' + FUEL_VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png',
  'fuel.css', 'shared.js', 'journal.js', 'insights.js', 'plan.js', 'app.js', 'coast.webp', 'evening.webp', 'foods.webp', 'pantry.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('fuel-v') === 0 && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf('/fuel/') === -1) return;
  const page = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html');
  e.respondWith(caches.open(VERSION).then(async c => {
    const key = page ? './' : e.request;
    const hit = await c.match(key, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (!hit) return fresh;
    if (page || /\.(css|js)$/.test(u.pathname)) {
      const slow = new Promise(res => setTimeout(() => res(null), 2500));
      try { const r = await Promise.race([fresh, slow]); if (r && r.ok) return r; } catch (err) {}
    }
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  }));
});
