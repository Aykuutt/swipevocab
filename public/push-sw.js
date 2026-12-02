// Günlük hatırlatma bildirimleri: Workbox'ın ürettiği service worker bu dosyayı importScripts ile yükler
// (vite.config.js). Sunucu (api/push-reminders.js) { title, body, url } gönderir.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Kelimanya", {
      body: data.body || "Bugünün kartları seni bekliyor.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "daily-reminder", // aynı gün ikinci bildirim gelirse öncekinin yerine geçer
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => w.url.startsWith(self.location.origin));
      return open ? open.focus() : self.clients.openWindow(target);
    }),
  );
});
