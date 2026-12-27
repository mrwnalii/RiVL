const CACHE_NAME = 'rivl-v45';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './public/exercises.json',
  './sobo.riv',
  './assets/rivl-app-icon.png',
  './assets/rivl-icon-180.png',
  './assets/rivl-icon-192.png',
  './assets/rivl-icon-512.png',
  './assets/rivl-mark.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = event.data ? { body: event.data.text() } : {};
  }
  const title = typeof payload.title === 'string' && payload.title ? payload.title.slice(0, 80) : 'RiVL';
  const options = {
    body: typeof payload.body === 'string' ? payload.body.slice(0, 180) : '',
    icon: './assets/rivl-icon-192.png',
    badge: './assets/rivl-mark.png',
    tag: typeof payload.tag === 'string' && payload.tag ? payload.tag.slice(0, 60) : 'rivl-reminder',
    data: { url: typeof payload.url === 'string' && payload.url ? payload.url : './' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target;
  try {
    target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  } catch (_) {
    target = new URL('./', self.registration.scope).href;
  }
  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const targetOrigin = new URL(target).origin;
    const existing = windowClients.find((client) => client.url === target)
      || windowClients.find((client) => { try { return new URL(client.url).origin === targetOrigin; } catch (_) { return false; } });
    if (existing) {
      try {
        if (existing.url !== target) await existing.navigate(target);
      } catch (_) {}
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target);
  })());
});
