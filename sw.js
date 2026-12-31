/*
 * Service Worker: macht prio.coach installierbar und offline nutzbar.
 * Eigene Dateien: zuerst das Netz, der Cache nur offline oder bei sehr langsamer Verbindung.
 * So arbeitet niemand mit einer alten Version weiter, die neuere Daten nicht kennt.
 * Bibliotheken (feste Versionen) kommen sofort aus dem Cache.
 * Anfragen an Supabase (Konto, Daten) laufen immer direkt übers Netz.
 */
const CACHE = 'prio-v13';
const Q = '?v=' + CACHE.split('-v')[1]; // wie in index.html
const SHELL = [
  './', './index.html', ...['style.css', 'boot.js', 'engine.js', 'week.js', 'multi.js', 'app.js', 'sync.js'].map(f => './' + f + Q),
  './manifest.webmanifest', './impressum.html', './datenschutz.html',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
];
const CDN = ['https://cdn.jsdelivr.net/', 'https://cdnjs.cloudflare.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // Umstieg von einer älteren Version: offene Fenster laufen noch mit altem Code, daher neu laden.
    if (old.length) (await self.clients.matchAll({ type: 'window' })).forEach(c => { c.navigate(c.url).catch(() => { /* beim nächsten Öffnen */ }); });
  })());
});
async function own(req) {
  const cache = await caches.open(CACHE);
  const hit = async () => (await cache.match(req)) || (req.mode === 'navigate' ? cache.match('./index.html') : undefined);
  const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    if (res.ok && !/[?&]neu=/.test(req.url)) cache.put(req, res.clone());
    return res;
  });
  const slow = new Promise(r => setTimeout(r, 4000)).then(hit);
  try { return (await Promise.race([net, slow])) || await net; }
  catch (err) { return (await hit()) || Response.error(); }
}
async function library(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin === self.location.origin) e.respondWith(own(req));
  else if (CDN.some(p => req.url.startsWith(p))) e.respondWith(library(req)); // Supabase: immer direkt übers Netz
});
