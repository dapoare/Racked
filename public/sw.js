// RACKED service worker: makes the game installable and playable offline (bot, practice).
// Online play needs a connection; the /ws relay is never touched here.
const SHELL = 'racked-shell-v1';
const ASSETS = 'racked-assets-v1';
const FONTS = 'racked-fonts-v1';
const KEEP = [SHELL, ASSETS, FONTS];
const CORE = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

// Script and style files the page HTML points at.
const refs = (html) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);

async function cacheShell() {
  const shell = await caches.open(SHELL);
  await shell.addAll(CORE);
  const html = await (await shell.match('/')).text();
  const assets = await caches.open(ASSETS);
  await assets.addAll(refs(html));
}

self.addEventListener('install', (e) => { e.waitUntil(cacheShell().then(() => self.skipWaiting())); });

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Drop old hashed files once a new build's page has been fetched.
async function prune(html) {
  const live = new Set(refs(html));
  const assets = await caches.open(ASSETS);
  for (const req of await assets.keys()) {
    const path = new URL(req.url).pathname;
    // Entry files no longer referenced are stale; lazily loaded chunks are kept until the entry they belong to changes.
    if (/\/assets\/(index|main|styles)-/.test(path) && !live.has(path)) await assets.delete(req);
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The accounts API and the admin are always live: never cached.
  if (url.origin === self.location.origin && /^\/(api|admin)(\/|$)/.test(url.pathname)) return;

  // Pages: network first so updates arrive at once; the cached page when offline.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          e.waitUntil((async () => {
            const html = await copy.clone().text();
            await (await caches.open(SHELL)).put('/', copy);
            await prune(html);
          })());
        }
        return res;
      } catch {
        return (await caches.match('/', { cacheName: SHELL })) || Response.error();
      }
    })());
    return;
  }

  // Hashed build files never change: cache first.
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    e.respondWith((async () => {
      const hit = await caches.match(req, { cacheName: ASSETS });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(ASSETS).then((a) => a.put(req, c))); }
      return res;
    })());
    return;
  }

  // Google Fonts: serve what we have, refresh in the background.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const cache = await caches.open(FONTS);
      const hit = await cache.match(req);
      const net = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    })());
    return;
  }

  // Other same-origin files (icons, logos page): cached copy when offline.
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(SHELL).then((s) => s.put(req, c))); }
      return res;
    }).catch(async () => (await caches.match(req)) || Response.error()));
  }
});
