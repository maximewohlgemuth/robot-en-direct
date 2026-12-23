// Appli installée : toujours la version en ligne d'abord, la dernière copie seulement si le réseau manque. Les gros historiques ne sont pas gardés.
const BOITE = 'robot-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('robot-') && k !== BOITE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), chezMoi = u.origin === location.origin && !/\/(histoire|volumes|proche)\//.test(u.pathname), police = /(^|\.)(googleapis|gstatic)\.com$/.test(u.hostname); if (e.request.method !== 'GET' || !chezMoi && !police) return;
  const cle = chezMoi ? u.origin + u.pathname : e.request.url;
  e.respondWith((async () => { const b = await caches.open(BOITE); if (police) { const v = await b.match(cle); if (v) return v; } try { const r = await fetch(e.request); if (r.ok) e.waitUntil(b.put(cle, r.clone())); return r; } catch (x) { const v = await b.match(cle); if (v) return v; throw x; } })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : clients.openWindow('./terminal.html'))); });
