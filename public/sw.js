// Lets the app open without a connection. It stores only the empty app shell and its assets;
// trip data is saved by the page itself (src/components/offline.ts).
const CACHE = "shell-v1";
const SHELLS = { trip: "/offline", home: "/" };
const TIMEOUT_MS = 8000;

/** Fetches the current shell and every asset it uses, then swaps it in as a whole. */
async function saveShells() {
  const cache = await caches.open(CACHE);
  const pages = [];
  const assets = new Set();
  for (const path of Object.values(SHELLS)) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok || response.redirected) throw new Error(`Could not save ${path}`);
    const html = await response.clone().text();
    for (const [url] of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) {
      assets.add(new URL(url.replaceAll("&amp;", "&"), location.origin).href);
    }
    pages.push([path, response]);
  }
  await Promise.all(
    [...assets].map(async (url) => {
      if (!(await cache.match(url))) await cache.add(url);
    }),
  );
  await Promise.all(pages.map(([path, response]) => cache.put(path, response)));
  for (const request of await cache.keys()) {
    const isAsset = new URL(request.url).pathname.startsWith("/_next/");
    if (isAsset && !assets.has(request.url)) await cache.delete(request);
  }
}

async function openPage(request, shell) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } catch (error) {
    const saved = await caches.match(shell);
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(saveShells().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Each online visit checks for a newer version of the app. If that fails, the old shell stays.
self.addEventListener("message", (event) => {
  if (event.data === "save-shells") event.waitUntil(saveShells().catch(() => {}));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    if (url.pathname === "/") event.respondWith(openPage(request, SHELLS.home));
    else if (/^\/t\/[^/]+\/?$/.test(url.pathname)) {
      event.respondWith(openPage(request, SHELLS.trip));
    }
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
  }
});
