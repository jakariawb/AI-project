self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Personal Assistant Alarm', body: event.data?.text() || '' };
  }

  const title = data.title || '⏰ Personal Assistant Alarm';
  const body =
    data.body ||
    'আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।';

  const options = {
    body,
    icon: '/jarvis-icon.svg',
    badge: '/jarvis-icon.svg',
    vibrate: [500, 200, 500, 200, 700],
    requireInteraction: true,
    renotify: true,
    tag: `assistant-alarm-${data.id || Date.now()}`,
    data: {
      url: '/phone-alarm',
      voiceText: data.voiceText || body,
      messages: data.messages || [body],
      title,
    },
    actions: [
      { action: 'open', title: 'Open & Speak Bangla' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const payload = event.notification.data || {};
  const targetUrl = payload.voiceText
    ? `/phone-alarm?speak=${encodeURIComponent(payload.voiceText)}`
    : '/phone-alarm';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/phone-alarm') && 'focus' in client) {
          client.postMessage({ type: 'PUSH_ALARM_CLICK', payload });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
