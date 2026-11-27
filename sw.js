/* Sakina Service Worker — v28 */
const VERSION = "v32";
const CACHE_STATIC = `prayer-static-${VERSION}`;
const CACHE_DYNAMIC = `prayer-dynamic-${VERSION}`;
const CACHE_AUDIO = "prayer-audio-v3";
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
  "/mushaf.html",
  "/mushaf-viewer.js",
  "/mushaf.css",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
];

const CDN_ASSETS = [
  "https://cdn.jsdelivr.net/npm/tsparticles@2.12.0/tsparticles.bundle.min.js",
  "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js",
];

const API_HOSTS = ["api.aladhan.com", "api.alquran.cloud", "quranapi.pages.dev", "www.mp3quran.net"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const staticCache = await caches.open(CACHE_STATIC);
      // إضافة كل أصل على حدة حتى لا يُفشل ملف واحد التثبيت بأكمله
      await Promise.allSettled(
        STATIC_ASSETS.map((url) => staticCache.add(url).catch(() => null))
      );
      const cdnCache = await caches.open(CACHE_CDN);
      await Promise.allSettled(
        CDN_ASSETS.map(async (url) => {
          try {
            const response = await fetch(url);
            if (response.ok) await cdnCache.put(url, response);
          } catch (e) { /* تجاهل: سيُخزَّن لاحقاً عند أول استخدام */ }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // حذف إصدارات الكاش القديمة فقط مع الإبقاء على كاش الإصدار الحالي.
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("prayer-") && !VALID_CACHES.includes(k))
          .map((k) => caches.delete(k))
      );
      // السيطرة على جميع الصفحات فوراً
      await self.clients.claim();
      // إخطار جميع الصفحات بالتحديث
      const clients = await self.clients.matchAll();
      clients.forEach((client) => client.postMessage({ type: "FORCE_RELOAD" }));
    })()
  );
});

// استقبال أمر التحديث الفوري من الصفحة
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data && event.data.type === "FORCE_RELOAD") {
    // تحديث الصفحة فوراً
  }
});

function isCacheable(response) {
  return response && response.ok && response.status === 200 && response.type !== "opaque";
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // GET فقط — لا نتدخل في POST أو غيره
  if (request.method !== "GET") return;

  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // شبكة فقط: البث والوكيل والتنزيلات وملفات القرآن (قد تتطلب Range).
  if (
    url.pathname.startsWith("/proxy") ||
    url.pathname.startsWith("/icecast-meta") ||
    url.pathname.startsWith("/download") ||
    url.pathname.startsWith("/quran/") ||
    url.pathname.startsWith("/api/tafseer/") || // يحفظها الخادم على القرص؛ الحالة يجب أن تبقى حيّة

    request.headers.has("range")
  ) {
    return; // مرّر الطلب للمتصفح/الخادم مباشرة
  }

  // CDN: كاش أولاً
  if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheable(response) || response.type === "opaque") {
            const clone = response.clone();
            caches.open(CACHE_CDN).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // API المواقيت والقرآن: Stale-While-Revalidate
  if (API_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(CACHE_DYNAMIC).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request)
            .then((response) => {
              if (isCacheable(response)) cache.put(request, response.clone()).catch(() => {});
              return response;
            })
            .catch(() => cached);
          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  // طلبات التنقل (فتح الصفحة): شبكة أولاً مع رجوع للكاش عند الانقطاع
  if (request.mode === "navigate") {
    const cacheKey = url.pathname === "/" ? "/index.html" : url.pathname;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            const clone = response.clone();
            caches.open(CACHE_STATIC).then((cache) => cache.put(cacheKey, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(cacheKey).then((c) => c || caches.match("/index.html") || caches.match("/")))
    );
    return;
  }

  // الأصول المحلية الثابتة: Stale-While-Revalidate (سرعة + تحديث تلقائي)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(CACHE_STATIC).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request)
            .then((response) => {
              if (isCacheable(response)) cache.put(request, response.clone()).catch(() => {});
              return response;
            })
            .catch(() => cached);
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
      .catch(() => caches.match(request))
  );
});
