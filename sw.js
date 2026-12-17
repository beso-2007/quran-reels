// Service worker: caches the app shell and the recitation audio the user actually uses,
// so the second visit works offline.
const SHELL_CACHE = "quran-reels-shell-v12";
const AUDIO_CACHE = "quran-audio-v1";

const SHELL_FILES = [
  "./",
  "./index.html",
  "./app.css",
  "./app.js",
  "./boot.js",
  "./js/data.js",
  "./js/render.js",
  "./js/encode.js",
  "./vendor/mp4-muxer.mjs",
  "./fonts/AmiriQuran.woff2",
  "./data/surahs.json",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== SHELL_CACHE && key !== AUDIO_CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (
    url.hostname === "everyayah.com" ||
    url.hostname === "api.qurancdn.com" ||
    url.hostname === "verses.quran.com" ||
    url.hostname === "mirrors.quranicaudio.com"
  ) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Network first, so a deployed update lands on the next load; the cache is the
  // offline fallback.
  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (err) {
        return cached || Response.error();
      }
    })
  );
});
