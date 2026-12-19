// GeoCalc service worker: cache the app shell, answer from cache first, refresh in the background.
const CACHE = "geocalc-v2";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      // Only our own old caches. A cache with another name belongs to something
      // else on this origin and is not ours to delete.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("geocalc-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  // Start the network refresh now, and hand it to waitUntil before this handler
  // returns. That is what keeps the worker alive for the fetch and the cache
  // write: waitUntil called later, from inside a callback, does not.
  // The same promise answers the page when nothing is cached.
  const refresh = fetch(req)
    .then((res) => {
      if (!res.ok) return res;
      const copy = res.clone();
      return caches.open(CACHE).then((c) => c.put(req, copy)).then(() => res);
    })
    .catch(() => null);

  e.waitUntil(refresh);

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return refresh.then((res) => res || caches.match("./index.html"));
    })
  );
});
