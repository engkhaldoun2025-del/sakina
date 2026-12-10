/* Sakina Service Worker — v33 */
const VERSION = "v33";
const CACHE_STATIC = `prayer-static-${VERSION}`;
const CACHE_DYNAMIC = `prayer-dynamic-${VERSION}`;
const CACHE_AUDIO = "prayer-audio-v4";
const CACHE_CDN = "prayer-cdn-v3";
const VALID_CACHES = [CACHE_STATIC, CACHE_DYNAMIC, CACHE_AUDIO, CACHE_CDN];

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/glass3d.css",
  "/app.js",
  "/enhancements.js",
  "/visual-effects.js",
  "/custom-visualizers.js",
  "/luxury-background.js",
  "/localization.js",
  "/frequency-analyzer.js",
  "/manifest.json",
  "/dua.html",
  "/lib/fireworks.min.js",
  "/lib/adhan.umd.js",
  "/mushaf.html",
  "/mushaf-viewer.js",
  "/mushaf.css",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/quran-mushaf/metadata/surah.json",
  "/quran-mushaf/metadata/chapter.json",
  "/quran-mushaf/metadata/thumn.json",
  "/quran-mushaf/metadata/shared/quran.json",
];

const AUDIO_ASSETS = [
  "/audio/adhan/makkah.mp3",
  "/audio/adhan/alafasy.mp3",
  "/audio/adhan/refaat.mp3",
  "/audio/adhan/qatami.mp3",
  "/quran-mushaf/assets/sounds/page-flip-sound.mp3",
];

const CDN_ASSETS = [
  "https://cdn.jsdelivr.net/npm/tsparticles@2.12.0/tsparticles.bundle.min.js",
  "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js",
];

const API_HOSTS = ["api.aladhan.com", "api.alquran.cloud", "quranapi.pages.dev", "www.mp3quran.net"];

function offlineJsonResponse(message) {
  return new Response(JSON.stringify({ error: message || "offline" }), {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function offlineResponse() {
  return new Response("Offline", {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function isCacheable(response) {
  return response && response.ok && response.status === 200 && response.type !== "opaque";
}

function isLocalAudioPath(pathname) {
  return pathname.startsWith("/audio/adhan/") || pathname === "/quran-mushaf/assets/sounds/page-flip-sound.mp3";
}

async function createRangeResponse(fullResponse, rangeHeader) {
  const buf = await fullResponse.arrayBuffer();
  const total = buf.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || "").trim());
  if (!match) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }
  let start;
  let end;
  if (match[1] === "" && match[2] === "") {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  } else if (match[1] === "") {
    const suffixLen = parseInt(match[2], 10);
    start = Math.max(0, total - suffixLen);
    end = total - 1;
  } else {
    start = parseInt(match[1], 10);
    end = match[2] !== "" ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }
  const sliced = buf.slice(start, end + 1);
  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": fullResponse.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(sliced.byteLength),
      "Accept-Ranges": "bytes",
    },
  });
}

async function handleLocalAudioRequest(request, url) {
  const cache = await caches.open(CACHE_AUDIO);
  const cacheKey = url.pathname;
  let cached = await cache.match(cacheKey);
  if (!cached) {
    try {
      const fullRes = await fetch(cacheKey);
      if (isCacheable(fullRes)) {
        await cache.put(cacheKey, fullRes.clone());
        cached = fullRes;
      }
    } catch (_) {
      cached = null;
    }
  }
  const rangeHeader = request.headers.get("range");
  if (cached) {
    return rangeHeader ? createRangeResponse(cached, rangeHeader) : cached;
  }
  try {
    return await fetch(request);
  } catch (_) {
    return offlineResponse();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const staticCache = await caches.open(CACHE_STATIC);
      await Promise.allSettled(
        STATIC_ASSETS.map((url) => staticCache.add(url).catch(() => null))
      );
      const audioCache = await caches.open(CACHE_AUDIO);
      await Promise.allSettled(
        AUDIO_ASSETS.map((url) => audioCache.add(url).catch(() => null))
      );
      const cdnCache = await caches.open(CACHE_CDN);
      await Promise.allSettled(
        CDN_ASSETS.map(async (url) => {
          try {
            const response = await fetch(url);
            if (response.ok) await cdnCache.put(url, response);
          } catch (_) {}
        })
      );
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("prayer-") && !VALID_CACHES.includes(k))
          .map((k) => caches.delete(k))
      );
      if (self.registration && self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (_) {}
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // ملفات الأذان وصوت قلب الصفحة المحلية: تدعم Range + العمل دون اتصال
  if (url.origin === self.location.origin && isLocalAudioPath(url.pathname)) {
    event.respondWith(handleLocalAudioRequest(request, url));
    return;
  }

  // شبكة فقط: البث والوكيل والتنزيلات وملفات القرآن وواجهات الخادم الحية
  if (
    url.pathname.startsWith("/proxy") ||
    url.pathname.startsWith("/icecast-meta") ||
    url.pathname.startsWith("/download") ||
    url.pathname.startsWith("/quran/") ||
    url.pathname.startsWith("/api/") ||
    request.headers.has("range")
  ) {
    return;
  }

  // CDN: كاش أولاً
  if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (isCacheable(response) || response.type === "opaque") {
            const clone = response.clone();
            caches.open(CACHE_CDN).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        } catch (_) {
          return offlineResponse();
        }
      })
    );
    return;
  }

  // API المواقيت والقرآن: Stale-While-Revalidate مع رد 503 منظم عند عدم التوفر
  if (API_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(CACHE_DYNAMIC).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request)
            .then((response) => {
              if (isCacheable(response)) cache.put(request, response.clone()).catch(() => {});
              return response;
            })
            .catch(() => cached || offlineJsonResponse("Network unavailable"));
          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  // طلبات التنقل: Navigation Preload / شبكة أولاً مع رجوع للكاش عند الانقطاع
  if (request.mode === "navigate") {
    const cacheKey = url.pathname === "/" ? "/index.html" : url.pathname;
    event.respondWith(
      (async () => {
        try {
          const preloaded = event.preloadResponse ? await event.preloadResponse : null;
          const response = preloaded || (await fetch(request));
          if (isCacheable(response)) {
            const clone = response.clone();
            caches.open(CACHE_STATIC).then((cache) => cache.put(cacheKey, clone)).catch(() => {});
          }
          return response;
        } catch (_) {
          const cached =
            (await caches.match(cacheKey)) ||
            (await caches.match("/index.html")) ||
            (await caches.match("/"));
          return cached || offlineResponse();
        }
      })()
    );
    return;
  }

  // الأصول المحلية الثابتة: Stale-While-Revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(CACHE_STATIC).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request)
            .then((response) => {
              if (isCacheable(response)) cache.put(request, response.clone()).catch(() => {});
              return response;
            })
            .catch(() => cached || offlineResponse());
          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  // كل ما تبقى: شبكة أولاً مع رجوع للكاش
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (isCacheable(response)) {
          const clone = response.clone();
          caches.open(CACHE_DYNAMIC).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) || offlineResponse())
  );
});
