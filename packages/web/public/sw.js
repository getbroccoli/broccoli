/* global caches, fetch, Request, Response, self */

const CACHE = "broccoli-updating-v1";
const UPDATING_PAGE = "/updating.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(UPDATING_PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(navigate(event.request));
});

async function navigate(request) {
  const response = await fetch(request).catch(() => Response.error());
  if (response.type !== "error" && ![502, 503, 504].includes(response.status)) return response;
  return (await caches.match(UPDATING_PAGE, { cacheName: CACHE })) ?? response;
}
