const BUILD = "612a8eb3d56601f2cabf65dd50dbc0b5f68eb5f5b33924ce38f9d49b51800aea";
const HASHES = {"index.html":"09d0b66b838d99cfd606ca14d9d576d85ec10f9b095005ab5cba2fd5d2f62651","licenses.txt":"3f9913c35ef15f46e860b68c084d945a817994a983998b1964a3c01a3a97b93d","manifest.webmanifest":"81a8502bae529c11dbcd3281f99e0951e1e4ce76cba8a697109ad6c284bba63a","icon-192.png":"ce9a49683eade51cb5069d06e8a3695ea2a9686c2a43fb2414dbfdebb4b7d94a","icon-512.png":"a2a0be1707d148eb35c8941325b8a86e82bfe9133623c42d15c0826d9b6da9b4","maskable-512.png":"4296f9efcca7db8a35c48bee1ed1a63e6417ca5ccc76c697e8fc812c0500317b","apple-touch-icon.png":"5f2f14a869881054bb8616950fc5dfc7ed5f229baa9596b329404d761beb045c"};
const base = self.registration.scope;
const prefix = "fermentlab:" + base + "|";
const current = prefix + BUILD;
const assets = new Map(
  Object.entries(HASHES).map(([path, hash]) => [
    new URL(path, base).href,
    hash,
  ]),
);

async function verified(url, hash) {
  const response = await fetch(url, { cache: "no-store", redirect: "error" });
  if (!response.ok) throw Error("Missing application file");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (hex !== hash) throw Error("Incomplete release");
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(bytes, { headers });
}
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const items = [];
      const queue = [...assets];
      while (queue.length)
        items.push(
          ...(await Promise.all(
            queue
              .splice(0, 3)
              .map(async ([url, hash]) => [url, await verified(url, hash)]),
          )),
        );
      const cache = await caches.open(current);
      await Promise.all(
        items.map(([url, response]) => cache.put(url, response)),
      );
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(prefix) && key !== current)
          .map((key) => caches.delete(key)),
      );
    })(),
  ),
);
self.addEventListener("message", (event) => {
  if (event.data === "apply") event.waitUntil(self.skipWaiting());
  if (event.data === "version") event.source?.postMessage({ version: BUILD });
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  const key = url.href === base ? base + "index.html" : url.href;
  if (!assets.has(key)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(current);
      const hit = await cache.match(key);
      if (hit) return hit;
      const response = await verified(key, assets.get(key));
      await cache.put(key, response.clone());
      return response;
    })(),
  );
});
