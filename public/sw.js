/* Dacovo PWA service worker: app-shell cache only.
   API/Gmail/backend requests are never cached. */
const CACHE = "dacovo-pwa-v8";
const SHELL = ["/", "/manifest.json", "/favicon.svg",
  "/icons/favicon-32.png", "/icons/icon-192.png",
  "/icons/icon-512.png", "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png", "/privacy.html", "/terms.html"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // backend/API: network only
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put("/", copy));
      return r;
    }).catch(() => caches.match("/")));
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)
    .then((r) => {
      if (r.ok && (url.pathname.startsWith("/_expo/") ||
          url.pathname.startsWith("/assets/") ||
          url.pathname.startsWith("/icons/"))) {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
      }
      return r;
    })));
});

// Web Push: payloads are intentionally minimal (title/body/url only).
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = data.title || "Dacovo parcel update";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Open Dacovo to see the latest parcel status.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/" },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => {
      for (const client of list) {
        if ("focus" in client) { client.navigate(url); return client.focus(); }
      }
      return clients.openWindow(url);
    }));
});
