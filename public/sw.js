/* ============================================================
   Mineral Group Guayana C.A. · Service Worker de notificaciones (Web Push)
   Solo PUSH: sin caché ni interceptación de fetch, para no interferir con la
   carga ni con las actualizaciones de la aplicación (gestionadas en main.tsx).
   Muestra la notificación cuando llega un push y, al pulsarla, enfoca o abre
   el navegador en la ruta indicada.
   ============================================================ */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function normalizarRutaNotif(raw) {
  var u = String(raw || '/').trim();
  if (!u || u === '/') return '#/';
  if (/^https?:\/\//i.test(u) || u.startsWith('#/')) return u;
  if (u.startsWith('/#/')) return u.slice(1);
  if (u.startsWith('/app/') || u === '/app') return '#' + u;
  if (u.startsWith('app/')) return '#/' + u;
  return '#/app' + (u.startsWith('/') ? u : '/' + u);
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Mineral Group Guayana C.A.';
  const options = {
    body: data.body || data.message || '',
    icon: data.icon || '/android-chrome-192x192.png',
    badge: '/favicon-32x32.png',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    vibrate: data.vibrate || [200, 100, 200],
    data: { url: normalizarRutaNotif(data.url || data.link || '/') },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const ruta = normalizarRutaNotif(event.notification.data && event.notification.data.url);
  const destino = /^https?:\/\//i.test(ruta) ? ruta : new URL(ruta, self.registration.scope).href;
  event.waitUntil((async () => {
    const clientes = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const cliente of clientes) {
      if ('focus' in cliente) {
        try {
          await cliente.focus();
          if (destino && 'navigate' in cliente) await cliente.navigate(destino);
          return;
        } catch (_e) { /* Si no permite navegar, al menos la ventana queda enfocada */ }
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(destino);
  })());
});
