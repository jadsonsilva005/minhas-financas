// Guarda o aplicativo no aparelho para abrir rápido e também sem internet.
const V = 'financas-v7', ARQ = ['./', 'index.html', 'app.css', 'entrar.css', 'app.js', 'motor.js', 'papel.js', 'jspdf.js', 'jspdf-tabela.js', 'visual.js', 'nuvem.js', 'config.js', 'manifest.webmanifest', 'icone-192.png', 'icones.css', 'Phosphor.woff2', 'letra.woff2', 'firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(ARQ)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('financas-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(V).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
