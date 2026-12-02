// Offline shell for GitBoard.
// Only the app's own files are cached. Requests to api.github.com (which carry your
// token) and every other origin are never touched or stored.
const CACHE = "ghqv-shell-v2"
const SHELL = ["./", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./favicon.png", "./favicon.svg"]

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (e) => {
  const req = e.request
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return

  // The page: try the network first so updates show up, fall back to the cached copy offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); return res })
        .catch(() => caches.match("./")),
    )
    return
  }
  // Icons and manifest: cache first.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)))
})
