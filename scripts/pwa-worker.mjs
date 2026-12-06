/* global self, caches */
const cacheName = "PWA_CACHE";
const assets = JSON.parse("PWA_ASSETS");
const appShell = "PWA_APP_SHELL";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        assets.map(
          (url) => new Request(url, { cache: "reload", redirect: "error" }),
        ),
      );
      await cache.put(
        "/",
        new Response(appShell, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  // Keep a previous resource cache for tabs still using a preceding release.
  event.waitUntil(
    (async () => {
      const keys = (await caches.keys()).filter(
        (name) => name.startsWith("las-margaritas-pwa-") && name !== cacheName,
      );
      await Promise.all(keys.slice(0, -1).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "check-workspace-shell")
    event.ports[0]?.postMessage("workspace-shell-ready");
});

async function openApp(request) {
  try {
    const response = await fetch(request, {
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (response.status < 500) return response;
  } catch {
    // The compiled application shell can start without the server.
  }
  const cache = await caches.open(cacheName);
  return (await cache.match("/")) ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(openApp(request));
  } else if (
    request.mode === "navigate" &&
    url.pathname === "/pwa/offline.html"
  ) {
    event.respondWith(
      Response.redirect(new URL("/", self.location.origin).href),
    );
  } else if (
    !url.search &&
    (assets.includes(url.pathname) || url.pathname.startsWith("/_next/static/"))
  ) {
    event.respondWith(
      (async () => {
        const current = await caches.open(cacheName);
        return (
          (await current.match(request)) ??
          (await caches.match(request)) ??
          fetch(request)
        );
      })(),
    );
  }
});
