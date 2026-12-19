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

// Etapa 4: push é o canal oficial de aviso ao profissional.
// Tag por tipo de aviso: um aviso novo do mesmo tipo substitui o
// anterior em vez de empilhar (agrupamento também no servidor).
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    renotify?: boolean;
  } = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "Swiftwapdrive", body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Swiftwapdrive", {
      body: data.body || "Arquivo salvo no Drive",
      icon: "/android-chrome-192x192.png",
      badge: "/favicon-32x32.png",
      tag: data.tag || "swiftwapdrive-file-saved",
      renotify: data.renotify === true,
      data: { url: data.url || "/" },
    } as NotificationOptions & { renotify: boolean }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data as { url?: string })?.url || "/";
  const parsed = new URL(raw, self.location.origin);
  // Só navega dentro do próprio app.
  const url = parsed.origin === self.location.origin
    ? parsed.href
    : `${self.location.origin}/`;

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
