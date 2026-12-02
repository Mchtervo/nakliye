/* İlham Perisi — kendi servis çalışanı (yalnız peri.<alan> adresinde). Nakliye'den bağımsız bildirim. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
// Kurulabilirlik için boş fetch dinleyicisi (önbellek yok — her şey ağdan)
self.addEventListener("fetch", () => {});

function mutlak(url) {
  try {
    return new URL(url || "/peri", self.location.origin).href;
  } catch {
    return self.location.origin + "/peri";
  }
}

self.addEventListener("push", (event) => {
  let veri = { baslik: "İlham Perisi", metin: "Yeni ilham var ✨", url: "/peri" };
  try {
    if (event.data) veri = { ...veri, ...event.data.json() };
  } catch {
    if (event.data) veri.metin = event.data.text();
  }
  const hedef = mutlak(veri.url);
  event.waitUntil(
    self.registration.showNotification(veri.baslik, {
      body: veri.metin,
      icon: "/peri-192.png",
      badge: "/peri-192.png",
      tag: "ilham-perisi",
      renotify: true,
      data: { url: hedef },
      vibrate: [60, 40, 60, 40, 120],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const hedef = mutlak(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (l) => {
      for (const p of l) {
        if ("focus" in p) {
          try {
            if (typeof p.navigate === "function") await p.navigate(hedef);
          } catch {
            /* yok */
          }
          return p.focus();
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(hedef) : undefined;
    })
  );
});
