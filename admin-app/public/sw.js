/* Shows notifications when the workspace is closed or in the background. It doesn't cache anything or touch page loads. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

/* Open copies of the workspace itself, not the sign-in page. */
const panels = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => new URL(c.url).pathname === '/');

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch (_) { /* shown with the default text */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'Thirdbots', { body: d.body || 'You have a new notification.', tag: d.tag, renotify: !!d.tag, icon: '/icons/icon-192.png', data: { url: d.url || '/#inbox' } });
    (await panels()).forEach(c => c.postMessage({ type: 'news' }));
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin);
  e.waitUntil((async () => {
    const open = (await panels())[0];
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    open.postMessage({ type: 'open', hash: url.hash });
  })());
});
