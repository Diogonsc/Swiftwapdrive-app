/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare let self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("index.html"), {
    denylist: [/^\/~oauth/],
  }),
);

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data: { title?: string; body?: string; url?: string } = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "SwiftWapDrive", body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "SwiftWapDrive", {
      body: data.body || "Arquivo salvo no Drive",
      icon: "/android-chrome-192x192.png",
      badge: "/favicon-32x32.png",
      tag: "swiftwapdrive-file-saved",
      renotify: true,
      data: { url: data.url || "/" },
    } as NotificationOptions & { renotify: boolean }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data as { url?: string })?.url || "/";
  const url = new URL(raw, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          void client.focus();
          if ("navigate" in client) void (client as WindowClient).navigate(url);
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});
