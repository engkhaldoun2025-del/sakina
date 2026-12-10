/*
 * سكينة — طبقة توافق أندرويد
 * ---------------------------------------------------------------------
 * في ويندوز والويب يعمل خلف الواجهة خادم محلي (server.js). على أندرويد لا يوجد
 * خادم، فهذا الملف يحاكي مساراته داخل التطبيق نفسه:
 *   /proxy?url=…           → طلب مباشر (CapacitorHttp يتجاوز قيود CORS)
 *   /api/reciters|radios   → واجهة MP3Quran الرسمية
 *   /api/ayat-timing       → واجهة MP3Quran الرسمية
 *   /api/tafseer/…         → المضمّن في التطبيق، ثم مستودع sakina-tafaseer (يُحفظ دون اتصال)
 *   الصوت (السور والإذاعات) → /__media في الطبقة الأصلية (SakinaWebViewClient.java):
 *       من عنوان التطبيق نفسه فيعمل محلل الترددات والمعادل، ويُمنع تحويل السورة إلى قارئ آخر
 *   /icecast-meta → /__icy · /cache-audio → /__cache · /download-status → /__cachestatus · /quran/… → ملفات محفوظة
 * ويجدول الأذان كإشعارات نظام بصوت الأذان المختار، فيعمل والتطبيق مغلق.
 * يُحقن هذا الملف أولاً في كل صفحة HTML عند تجهيز مجلد www.
 */
(function () {
  "use strict";

  var ORIGIN = window.location.origin;
  var nativeFetch = window.fetch.bind(window);
  var TAFSEER_REMOTE = "https://cdn.jsdelivr.net/gh/engkhaldoun2025-del/sakina-tafaseer@main/";
  var TAFSEER_REMOTE_FALLBACK = "https://raw.githubusercontent.com/engkhaldoun2025-del/sakina-tafaseer/main/";
  var TAFSEER_BUNDLED = { "muyassar": 1, "maany": 1, "nozool-wahidy": 1 };
  var TAFSEER_BOOKS = ["muyassar", "maany", "nozool-wahidy", "saady", "earab", "baghawy",
    "katheer", "waseet", "qortoby", "tanweer", "tabary"];
  var TAFSEER_CACHE = "sakina-tafaseer-v1";
  var bulk = {}; // book -> { running, failed }

  window.__sakinaAndroid = true;

  function json(status, obj, extraHeaders) {
    var headers = { "Content-Type": "application/json; charset=utf-8" };
    if (extraHeaders) for (var k in extraHeaders) headers[k] = extraHeaders[k];
    return new Response(JSON.stringify(obj), { status: status, headers: headers });
  }

  function localPath(input) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (!url) return null;
    try {
      var u = new URL(url, ORIGIN);
      if (u.origin !== ORIGIN) return null;
      return u;
    } catch (_) { return null; }
  }

  // ── التفاسير ──
  function tafseerCached(book, sura) {
    if (!("caches" in window)) return Promise.resolve(null);
    return caches.open(TAFSEER_CACHE).then(function (c) {
      return c.match(ORIGIN + "/__tafseer/" + book + "/" + sura);
    }).catch(function () { return null; });
  }

  function getTafseer(book, sura) {
    if (TAFSEER_BUNDLED[book]) {
      return nativeFetch("/quran-mushaf/tafaseer/" + book + "/" + sura + ".json").then(function (r) {
        if (!r.ok) return json(404, { error: "No tafseer for this sura" });
        return r.text().then(function (t) { return new Response(t, { status: 200, headers: { "Content-Type": "application/json" } }); });
      });
    }
    return tafseerCached(book, sura).then(function (hit) {
      if (hit) return hit.text().then(function (t) { return new Response(t, { status: 200, headers: { "Content-Type": "application/json" } }); });
      var path = book + "/" + sura + ".json";
      var tryRemote = function (base) {
        return nativeFetch(base + path).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.text();
        });
      };
      return tryRemote(TAFSEER_REMOTE).catch(function () { return tryRemote(TAFSEER_REMOTE_FALLBACK); })
        .then(function (text) {
          JSON.parse(text); // تحقق من سلامة البيانات قبل الحفظ
          if ("caches" in window) {
            caches.open(TAFSEER_CACHE).then(function (c) {
              return c.put(ORIGIN + "/__tafseer/" + book + "/" + sura,
                new Response(text, { headers: { "Content-Type": "application/json" } }));
            }).catch(function () {});
          }
          return new Response(text, { status: 200, headers: { "Content-Type": "application/json" } });
        })
        .catch(function (e) { return json(502, { error: "offline", detail: String(e && e.message) }); });
    });
  }

  function tafseerStatus(book) {
    var state = bulk[book] || { running: false, failed: 0 };
    if (TAFSEER_BUNDLED[book]) return Promise.resolve({ book: book, bundled: true, saved: 114, total: 114, running: false, failed: 0 });
    if (!("caches" in window)) return Promise.resolve({ book: book, bundled: false, saved: 0, total: 114, running: false, failed: 0 });
    return caches.open(TAFSEER_CACHE).then(function (c) { return c.keys(); }).then(function (keys) {
      var prefix = "/__tafseer/" + book + "/";
      var saved = keys.filter(function (k) { return new URL(k.url).pathname.indexOf(prefix) === 0; }).length;
      return { book: book, bundled: false, saved: saved, total: 114, running: state.running, failed: state.failed };
    });
  }

  function downloadWholeTafseer(book) {
    if (TAFSEER_BUNDLED[book] || (bulk[book] && bulk[book].running)) return;
    var state = bulk[book] = { running: true, failed: 0 };
    var next = 1;
    function worker() {
      if (next > 114) return Promise.resolve();
      var sura = next++;
      return getTafseer(book, sura).then(function (r) { if (!r.ok) state.failed++; }, function () { state.failed++; }).then(worker);
    }
    Promise.all([worker(), worker(), worker(), worker()]).then(function () { state.running = false; });
  }

  // ── اعتراض fetch للمسارات المحلية ──
  window.fetch = function (input, init) {
    var u = localPath(input);
    if (!u) return nativeFetch(input, init);
    var p = u.pathname;
    var q = u.searchParams;
    var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();

    if (p === "/proxy") {
      // فحص توفر الصوت (HEAD) يمر بالوكيل الأصلي ليُطبَّق منع التحويل إلى قارئ آخر؛ وطلبات JSON مباشرة
      if (method === "HEAD") {
        if (mediaMode === "direct") return Promise.resolve(new Response(null, { status: 200 }));
        return nativeFetch(mediaProxyUrl(q.get("url")), { method: "HEAD" });
      }
      return nativeFetch(q.get("url"));
    }
    if (p === "/api/reciters") {
      return nativeFetch("https://www.mp3quran.net/api/v3/reciters?language=" + (q.get("lang") === "en" ? "eng" : "ar"));
    }
    if (p === "/api/radios") {
      return nativeFetch("https://www.mp3quran.net/api/v3/radios?language=" + (q.get("lang") === "en" ? "eng" : "ar"));
    }
    if (p === "/api/ayat-timing") {
      return nativeFetch("https://www.mp3quran.net/api/v3/ayat_timing?surah=" + encodeURIComponent(q.get("surah") || "") +
        "&read=" + encodeURIComponent(q.get("read") || "123"));
    }
    var m = /^\/api\/tafseer\/([a-z-]+)\/(\d{1,3}|status|download)$/.exec(p);
    if (m && TAFSEER_BOOKS.indexOf(m[1]) >= 0) {
      if (m[2] === "status") return tafseerStatus(m[1]).then(function (s) { return json(200, s); });
      if (m[2] === "download") {
        if (method !== "POST") return Promise.resolve(json(405, { error: "POST required" }));
        downloadWholeTafseer(m[1]);
        return tafseerStatus(m[1]).then(function (s) { return json(202, s); });
      }
      var sura = parseInt(m[2], 10);
      if (!(sura >= 1 && sura <= 114)) return Promise.resolve(json(400, { error: "Invalid sura" }));
      return getTafseer(m[1], sura);
    }
    if (p === "/download-status") return nativeFetch(ORIGIN + "/__cachestatus?name=" + encodeURIComponent(q.get("name") || ""));
    if (p === "/cache-audio" || p === "/download") {
      return nativeFetch(ORIGIN + "/__cache?u=" + encodeURIComponent(q.get("url") || "") + "&name=" + encodeURIComponent(q.get("name") || ""));
    }
    if (p === "/icecast-meta") return nativeFetch(ORIGIN + "/__icy?u=" + encodeURIComponent(q.get("url") || ""));
    if (p === "/open-ayat") return Promise.resolve(new Response("", { status: 404 }));
    return nativeFetch(input, init);
  };

  // ═══════════════ الصوت ═══════════════
  // المسار الأساسي: كل مصدر خارجي يمر بالوكيل الأصلي /__media (عنوان التطبيق نفسه) فيعمل محلل الترددات
  // والمعادل ويُمنع تحويل السورة إلى قارئ آخر.
  // 3.9.6 — لا نقطة فشل واحدة بعد اليوم: إن تعطل الوكيل الأصلي على هاتف ما (حماية CDN، شهادة SSL، ...)
  // يتحول التطبيق تلقائياً إلى «التشغيل المباشر» عبر شبكة المتصفح نفسها، ويعرض السبب للمستخدم.
  var MODE_KEY = "sakina_media_mode_v2";      // { mode: "proxy"|"direct", at, reason }
  var DIAG_KEY = "sakina_media_diag_v2";
  var TEST_URL = "https://server8.mp3quran.net/afs/001.mp3";
  var mediaMode = "proxy";
  try {
    var savedMode = JSON.parse(localStorage.getItem(MODE_KEY) || "null");
    // القرار يُعاد فحصه كل 12 ساعة (قد يكون العطل مؤقتاً في الشبكة)
    if (savedMode && savedMode.mode === "direct" && Date.now() - savedMode.at < 12 * 3600 * 1000) mediaMode = "direct";
  } catch (_) {}
  window.__sakinaMediaMode = function () { return mediaMode; };
  window.__sakinaResetMediaMode = function () {
    mediaMode = "proxy";
    try { localStorage.removeItem(MODE_KEY); } catch (_) {}
  };

  function setMediaMode(mode, reason) {
    if (mode === mediaMode) {
      if (mode === "direct") {
        try { localStorage.setItem(MODE_KEY, JSON.stringify({ mode: mode, at: Date.now(), reason: reason || "" })); } catch (_) {}
      }
      return;
    }
    mediaMode = mode;
    try { localStorage.setItem(MODE_KEY, JSON.stringify({ mode: mode, at: Date.now(), reason: reason || "" })); } catch (_) {}
    console.warn("[سكينة] وضع الصوت:", mode, reason || "");
    if (mode === "direct") toast("تعذّر عمل وكيل الصوت الداخلي (" + (reason || "سبب غير معروف") + ") — تم التحويل إلى التشغيل المباشر. التلاوة تعمل، ومحلل الترددات قد لا يتفاعل.", 9000);
  }

  // fetch المتصفح الأصلي (قبل أن يحوّله CapacitorHttp إلى طبقة Java): لاختبار شبكة WebView نفسها
  function webFetch(u, opts) {
    var f = window.CapacitorWebFetch || nativeFetch;
    return f(u, opts);
  }

  function mediaProxyUrl(remote) { return ORIGIN + "/__media?u=" + encodeURIComponent(remote); }
  function remoteOf(value) {
    var u = localPath(value);
    if (u) {
      if (u.pathname === "/proxy" || u.pathname === "/__media") return u.searchParams.get("url") || u.searchParams.get("u");
      return null;
    }
    return /^https?:\/\//i.test(value) ? value : null;
  }
  function isSameOriginMedia(value) {
    if (!value) return false;
    if (/^(blob|data):/i.test(value)) return true;
    var u = localPath(value);
    return !!(u && u.pathname !== "/proxy");
  }
  function directMediaUrl(value, el, forceDirect) {
    if (typeof value !== "string" || !value) return value;
    var remote = remoteOf(value);
    if (!remote) return value; // ملف داخل التطبيق (الأذان) أو سورة محفوظة /quran/
    if (forceDirect || mediaMode === "direct") {
      // تشغيل مباشر: دون وضع CORS (الخوادم لا ترسل ترويساته) — ولن يُربط بمحلل الترددات حتى لا يُكتم
      if (el && el.hasAttribute && el.hasAttribute("crossorigin")) el.removeAttribute("crossorigin");
      if (el) el.__sakinaRemote = remote;
      return remote;
    }
    if (el) el.__sakinaRemote = remote;
    return mediaProxyUrl(remote);
  }
  var srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
  var volDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "volume");
  var timeDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime");
  var durDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "duration");
  var pausedDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "paused");
  var errDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "error");
  var NativeAudio = window.Audio;
  var origPlay = HTMLMediaElement.prototype.play;
  var origPause = HTMLMediaElement.prototype.pause;
  var activeAudioEl = null;
  var ducked = false;

  // عنصر صوت منفصل غير مرتبط بـ Web Audio يُستخدم فقط إذا رُبط العنصر الأساسي مسبقاً بـ MediaElementSource
  // ثم احتاج للتشغيل المباشر عبر نطاق آخر (لتفادي كتم Chromium الإجباري).
  function ensureShadowAudio(el) {
    if (el.__sakinaShadow) return el.__sakinaShadow;
    var s = NativeAudio ? new NativeAudio() : document.createElement("audio");
    s.preload = "none";
    el.__sakinaShadow = s;
    ["play", "playing", "pause", "ended", "error", "loadedmetadata", "canplay", "timeupdate"].forEach(function (ev) {
      s.addEventListener(ev, function () {
        if (!el.__sakinaUsingShadow) return;
        try { el.dispatchEvent(new Event(ev)); } catch (_) {}
      });
    });
    return s;
  }

  function applyMediaSrc(el, value) {
    var out = directMediaUrl(value, el);
    if (el.__sakinaCaptured && el.__sakinaRemote && out === el.__sakinaRemote) {
      // العنصر مقيد بـ Web Audio: نشغّل الرابط المباشر عبر عنصر غير مقيد
      var shadow = ensureShadowAudio(el);
      el.__sakinaUsingShadow = true;
      el.__sakinaShadowError = null;
      if (volDesc && volDesc.get) shadow.volume = volDesc.get.call(el);
      srcDesc.set.call(shadow, out);
      try { origPause.call(el); } catch (_) {}
      srcDesc.set.call(el, "");
      return out;
    }
    if (el.__sakinaUsingShadow) {
      el.__sakinaUsingShadow = false;
      try { origPause.call(el.__sakinaShadow); srcDesc.set.call(el.__sakinaShadow, ""); } catch (_) {}
    }
    if (typeof out === "string" && out.indexOf(ORIGIN + "/__media?") === 0) watchProxyFailure(el, out);
    srcDesc.set.call(el, out);
    return out;
  }

  if (srcDesc && srcDesc.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get: function () {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) return srcDesc.get.call(this.__sakinaShadow);
        return srcDesc.get.call(this);
      },
      set: function (v) { applyMediaSrc(this, v); },
    });
  }
  if (volDesc && volDesc.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "volume", {
      configurable: true,
      enumerable: volDesc.enumerable,
      get: function () { return volDesc.get.call(this); },
      set: function (v) {
        volDesc.set.call(this, v);
        if (this.__sakinaShadow) volDesc.set.call(this.__sakinaShadow, ducked ? v * 0.25 : v);
      },
    });
  }
  if (pausedDesc && pausedDesc.get) {
    Object.defineProperty(HTMLMediaElement.prototype, "paused", {
      configurable: true,
      get: function () {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) return pausedDesc.get.call(this.__sakinaShadow);
        return pausedDesc.get.call(this);
      },
    });
  }
  if (timeDesc && timeDesc.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
      configurable: true,
      get: function () {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) return timeDesc.get.call(this.__sakinaShadow);
        return timeDesc.get.call(this);
      },
      set: function (v) {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) timeDesc.set.call(this.__sakinaShadow, v);
        else timeDesc.set.call(this, v);
      },
    });
  }
  if (durDesc && durDesc.get) {
    Object.defineProperty(HTMLMediaElement.prototype, "duration", {
      configurable: true,
      get: function () {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) return durDesc.get.call(this.__sakinaShadow);
        return durDesc.get.call(this);
      },
    });
  }
  if (errDesc && errDesc.get) {
    Object.defineProperty(HTMLMediaElement.prototype, "error", {
      configurable: true,
      get: function () {
        if (this.__sakinaUsingShadow && this.__sakinaShadow) return errDesc.get.call(this.__sakinaShadow);
        return errDesc.get.call(this);
      },
    });
  }
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLMediaElement && String(name).toLowerCase() === "src") {
      applyMediaSrc(this, value);
      return;
    }
    return origSetAttr.call(this, name, value);
  };

  // ── تشخيص: لماذا فشل الوكيل؟ وهل تعمل شبكة المتصفح مباشرة؟ ──
  var decisions = {}; // remote -> Promise<{switched, genuine, reason}>
  function probeNative(remote) {
    return nativeFetch(ORIGIN + "/__probe?u=" + encodeURIComponent(remote))
      .then(function (r) { return r.json(); })
      .catch(function (e) { return { ok: false, status: 0, error: "الوكيل الأصلي لا يستجيب: " + (e && e.message) }; });
  }
  function probeDirect(remote) {
    // نختبر عبر عنصر <audio> غير مرتبط بـ Web Audio حتى لا نُخدع بردود 403/404/500 في no-cors
    return new Promise(function (resolve) {
      var a = document.createElement("audio");
      a.preload = "metadata";
      a.muted = true;
      var done = false;
      var timer = setTimeout(function () { finish(false); }, 10000);
      function finish(ok) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { srcDesc.set.call(a, ""); } catch (_) {}
        resolve(ok);
      }
      a.addEventListener("loadedmetadata", function () { finish(true); });
      a.addEventListener("canplay", function () { finish(true); });
      a.addEventListener("error", function () { finish(false); });
      srcDesc.set.call(a, remote);
      a.load();
    });
  }
  function decide(remote) {
    if (decisions[remote]) return decisions[remote];
    var p = probeNative(remote).then(function (pr) {
      saveDiag({ lastProbe: pr, lastUrl: remote, at: Date.now() });
      if (pr && (pr.blocked || pr.status === 404 || pr.status === 410)) {
        return { genuine: true, reason: pr.error || "السورة غير متوفرة لهذا القارئ" };
      }
      var reason = pr && pr.ok ? "الوكيل يصل للملف لكن مشغّل WebView لم يستقبله" : ((pr && pr.error) || ("HTTP " + (pr && pr.status)));
      return probeDirect(remote).then(function (directOk) {
        saveDiag({ directOk: directOk });
        if (directOk) {
          // لا نحوّل الوضع العام إلى "direct" بسبب إذاعة واحدة متعثرة إذا كان الوكيل يعمل مع الخادم الرئيسي
          if (remote === TEST_URL) { setMediaMode("direct", reason); return { switched: true, reason: reason }; }
          return { switched: true, perUrlOnly: true, reason: reason };
        }
        return { reason: navigator.onLine === false ? "لا يوجد اتصال بالإنترنت" : reason };
      });
    });
    decisions[remote] = p;
    setTimeout(function () { delete decisions[remote]; }, 60000);
    return p;
  }

  function watchProxyFailure(el, proxied) {
    if (el.__sakinaWatched === proxied) return;
    el.__sakinaWatched = proxied;
    var remote = remoteOf(proxied);
    el.addEventListener("error", function onErr() {
      el.removeEventListener("error", onErr);
      if (el.__sakinaWatched !== proxied) return;
      var cur = srcDesc.get.call(el);
      if (cur !== proxied || !el.error || el.error.code === 1 /* ABORTED */) return;
      decide(remote).then(function (d) {
        if (d.genuine) { reportFailure(d.reason); return; }
        if (!d.switched) { reportFailure(d.reason); return; }
        // استرداد: إن بقي العنصر على الرابط الفاشل نفسه، أعد تحميله مباشرة وشغّله
        if (srcDesc.get.call(el) === proxied && !el.__sakinaRetrying) {
          el.__sakinaRetrying = true;
          if (el.__sakinaCaptured) {
            var shadow = ensureShadowAudio(el);
            el.__sakinaUsingShadow = true;
            if (volDesc && volDesc.get) shadow.volume = volDesc.get.call(el);
            srcDesc.set.call(shadow, directMediaUrl(remote, el, d.perUrlOnly));
            try { origPause.call(el); srcDesc.set.call(el, ""); } catch (_) {}
            if (el.__sakinaWantPlay) origPlay.call(shadow).catch(function () {});
          } else {
            srcDesc.set.call(el, directMediaUrl(remote, el, d.perUrlOnly));
            if (el.__sakinaWantPlay) origPlay.call(el).catch(function () {});
          }
          setTimeout(function () { el.__sakinaRetrying = false; }, 3000);
        }
      });
    });
  }

  // ── خدمة التشغيل في الخلفية (تستمر التلاوة عند إغلاق الشاشة) ──
  var bgStopTimer = null;
  var bgRunning = false;
  var bgTitleObs = null;
  function bgMeta() {
    var stEl = document.getElementById("radioStationName");
    var trEl = document.getElementById("radioTrackTitle");
    var title = (stEl && stEl.textContent && stEl.textContent.trim()) || "سكينة";
    var subtitle = (trEl && trEl.textContent && trEl.textContent.trim()) || "جارٍ تشغيل التلاوة";
    return { title: title, subtitle: subtitle };
  }
  function syncMediaSessionMeta(m, isPlaying) {
    try {
      if (navigator.mediaSession && typeof MediaMetadata === "function") {
        navigator.mediaSession.metadata = new MediaMetadata({ title: m.subtitle, artist: m.title, album: "سكينة" });
        navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
      }
    } catch (_) {}
  }
  function bindMediaSessionHandlers() {
    try {
      if (!navigator.mediaSession || !navigator.mediaSession.setActionHandler) return;
      var handlers = {
        play: function () { window.__sakinaMediaAction("play"); },
        pause: function () { window.__sakinaMediaAction("pause"); },
        stop: function () { window.__sakinaMediaAction("stop"); },
        nexttrack: function () { window.__sakinaMediaAction("next"); },
        previoustrack: function () { window.__sakinaMediaAction("prev"); },
      };
      for (var k in handlers) {
        try { navigator.mediaSession.setActionHandler(k, handlers[k]); } catch (_) {}
      }
    } catch (_) {}
  }
  function ensureBgTitleObserver() {
    if (bgTitleObs || !window.MutationObserver) return;
    var attach = function () {
      var tr = document.getElementById("radioTrackTitle");
      var st = document.getElementById("radioStationName");
      if (!tr && !st) return;
      bgTitleObs = new MutationObserver(function () {
        if (!bgRunning || !activeAudioEl || activeAudioEl.paused) return;
        var m = bgMeta();
        var pb = plugin("SakinaPlayback");
        if (pb && pb.update) pb.update({ title: m.title, subtitle: m.subtitle, playing: true }).catch(function () {});
        syncMediaSessionMeta(m, true);
      });
      if (tr) bgTitleObs.observe(tr, { childList: true, characterData: true, subtree: true });
      if (st) bgTitleObs.observe(st, { childList: true, characterData: true, subtree: true });
    };
    if (document.body) attach(); else document.addEventListener("DOMContentLoaded", attach);
  }
  function notifyBgStart() {
    clearTimeout(bgStopTimer);
    bgRunning = true;
    ensureBgTitleObserver();
    bindMediaSessionHandlers();
    var pb = plugin("SakinaPlayback");
    var m = bgMeta();
    if (pb && pb.start) pb.start({ title: m.title, subtitle: m.subtitle, playing: true }).catch(function () {});
    syncMediaSessionMeta(m, true);
  }
  function notifyBgStop(delayMs) {
    clearTimeout(bgStopTimer);
    var pb = plugin("SakinaPlayback");
    var m = bgMeta();
    if (pb && pb.update && bgRunning) pb.update({ title: m.title, subtitle: m.subtitle, playing: false }).catch(function () {});
    syncMediaSessionMeta(m, false);
    bgStopTimer = setTimeout(function () {
      // إذا كان هناك انتقال تلقائي للسورة التالية قيد التحميل، لا نُغلق الخدمة قبل استقرارها
      if (activeAudioEl && !activeAudioEl.paused) return;
      bgRunning = false;
      if (pb && pb.stop) pb.stop().catch(function () {});
      try { if (navigator.mediaSession) navigator.mediaSession.playbackState = "none"; } catch (_) {}
    }, delayMs || 4000);
  }
  function watchBgPlayback(el) {
    if (el.__sakinaBgWatched || el.muted) return;
    el.__sakinaBgWatched = true;
    el.addEventListener("playing", function () { if (!el.muted) { activeAudioEl = el; notifyBgStart(); } });
    // عند انتهاء سورة، نعطي مهلة 15 ثانية لتحميل السورة التالية دون إسقاط خدمة الخلفية
    el.addEventListener("ended", function () { if (!el.muted) notifyBgStop(15000); });
    el.addEventListener("pause", function () {
      if (el.muted) return;
      var curSrc = "";
      try { curSrc = el.src || ""; } catch (_) {}
      // إذا فُرّغ المصدر (radioStop)، أوقف الخدمة فوراً؛ أما الإيقاف المؤقت فينتظر 15 ثانية
      notifyBgStop(curSrc ? 15000 : 400);
    });
  }

  window.__sakinaMediaAction = function (action) {
    var el = activeAudioEl;
    if (action === "duck") {
      ducked = true;
      if (el && volDesc && volDesc.get) {
        if (el.__sakinaPreDuckVol == null) el.__sakinaPreDuckVol = volDesc.get.call(el);
        var dv = el.__sakinaPreDuckVol * 0.25;
        volDesc.set.call(el, dv);
        if (el.__sakinaShadow) volDesc.set.call(el.__sakinaShadow, dv);
      }
      return;
    }
    if (action === "unduck") {
      ducked = false;
      if (el && el.__sakinaPreDuckVol != null) {
        var rv = el.__sakinaPreDuckVol;
        el.__sakinaPreDuckVol = null;
        volDesc.set.call(el, rv);
        if (el.__sakinaShadow) volDesc.set.call(el.__sakinaShadow, rv);
      }
      return;
    }
    if (action === "next") {
      var nb = document.getElementById("radioNextSurah");
      if (nb && nb.offsetParent !== null) { nb.click(); return; }
      return;
    }
    if (action === "prev") {
      var pbBtn = document.getElementById("radioPrevSurah");
      if (pbBtn && pbBtn.offsetParent !== null) { pbBtn.click(); return; }
      return;
    }
    if (action === "stop") {
      if (el) {
        try {
          el.pause();
          var playBtn = document.getElementById("radioPlayBtn");
          if (playBtn && playBtn.classList.contains("playing")) playBtn.click();
        } catch (_) {}
      }
      notifyBgStop(100);
      return;
    }
    if (action === "pause") {
      if (el && !el.paused) {
        try { el.pause(); } catch (_) {}
      }
      return;
    }
    if (action === "play") {
      if (el && el.paused && el.src) {
        el.play().catch(function () {
          var b = document.getElementById("radioPlayBtn");
          if (b && !b.classList.contains("playing")) b.click();
        });
      } else {
        var b = document.getElementById("radioPlayBtn");
        if (b && !b.classList.contains("playing")) b.click();
      }
      return;
    }
    if (action === "toggle") {
      if (el && el.src) {
        if (el.paused) window.__sakinaMediaAction("play");
        else window.__sakinaMediaAction("pause");
      } else {
        var tb = document.getElementById("radioPlayBtn");
        if (tb) tb.click();
      }
    }
  };

  // play(): إن فشل التشغيل عبر الوكيل، نقرر (فحص سريع) ونعيد المحاولة مباشرة قبل أن يرى التطبيق الفشل
  HTMLMediaElement.prototype.play = function () {
    var el = this;
    el.__sakinaWantPlay = true;
    if (!el.muted) activeAudioEl = el;
    watchBgPlayback(el);
    if (el.__sakinaUsingShadow && el.__sakinaShadow) {
      return origPlay.call(el.__sakinaShadow);
    }
    var p = origPlay.call(el);
    if (!p || typeof p.then !== "function") return p;
    return p.catch(function (err) {
      var cur = srcDesc.get.call(el) || "";
      if (cur.indexOf(ORIGIN + "/__media?") !== 0 || (err && err.name === "NotAllowedError") || (err && err.name === "AbortError")) throw err;
      var remote = remoteOf(cur);
      return Promise.race([decide(remote), new Promise(function (r) { setTimeout(function () { r({ reason: "انتهت مهلة الفحص" }); }, 15000); })])
        .then(function (d) {
          if (d.switched && srcDesc.get.call(el) === cur) {
            applyMediaSrc(el, directMediaUrl(remote, el, d.perUrlOnly));
            if (el.__sakinaUsingShadow && el.__sakinaShadow) return origPlay.call(el.__sakinaShadow);
            return origPlay.call(el);
          }
          if (d.switched && srcDesc.get.call(el) !== cur) {
            if (el.__sakinaUsingShadow && el.__sakinaShadow) return origPlay.call(el.__sakinaShadow);
            return; // أعاد الاسترداد التحميل بالفعل
          }
          if (!d.genuine) reportFailure(d.reason);
          throw err;
        });
    });
  };
  HTMLMediaElement.prototype.pause = function () {
    this.__sakinaWantPlay = false;
    if (this.__sakinaUsingShadow && this.__sakinaShadow) return origPause.call(this.__sakinaShadow);
    return origPause.call(this);
  };

  // ── ربط محلل الترددات «عند الأمان فقط» ──
  // ربط عنصر صوت بمحرك Web Audio يكتم أي مصدر من نطاق آخر (سياسة المتصفح). لذلك نعطي التطبيق
  // عقدة وسيطة فوراً، ولا نربط العنصر الحقيقي إلا بعد نجاح تحميل مصدر من داخل التطبيق (وليس في loadstart).
  // في وضع التشغيل المباشر يُسمع الصوت مباشرة من مكبر الهاتف دون محلل — بدل الصمت التام.
  (function lazyMediaSource() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !AC.prototype.createMediaElementSource) return;
    var origCreate = AC.prototype.createMediaElementSource;
    AC.prototype.createMediaElementSource = function (el) {
      if (el.__sakinaNode) {
        if (el.__sakinaNode.context !== this) throw new DOMException("HTMLMediaElement already connected previously to a different MediaElementSourceNode.", "InvalidStateError");
        return el.__sakinaNode;
      }
      var ctx = this;
      var node = ctx.createGain();
      el.__sakinaNode = node;
      function capture() {
        if (el.__sakinaCaptured || el.__sakinaUsingShadow || mediaMode === "direct") return;
        var cur = el.currentSrc || srcDesc.get.call(el);
        if (!isSameOriginMedia(cur)) return;
        try { origCreate.call(ctx, el).connect(node); el.__sakinaCaptured = true; } catch (e) { console.warn("[سكينة] ربط المحلل:", e); }
      }
      capture();
      el.addEventListener("canplay", capture);
      el.addEventListener("playing", capture);
      return node;
    };
  })();

  // ── إظهار سبب الفشل للمستخدم (بدل الصمت) ──
  var lastToastAt = 0;
  function reportFailure(reason) {
    if (!reason || Date.now() - lastToastAt < 4000) return;
    toast("تعذّر تشغيل التلاوة: " + reason, 7000);
  }
  function toast(msg, ms) {
    lastToastAt = Date.now();
    var show = function () {
      var t = document.getElementById("sakina-toast");
      if (!t) {
        t = document.createElement("div");
        t.id = "sakina-toast";
        t.setAttribute("role", "status");
        t.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:2147483646;" +
          "background:rgba(12,18,36,.95);color:#fff;border:1px solid rgba(212,175,55,.55);border-radius:14px;padding:12px 14px;" +
          "font:14px/1.6 'Tajawal','Cairo',sans-serif;direction:rtl;text-align:right;box-shadow:0 10px 30px rgba(0,0,0,.4);" +
          "transition:opacity .3s;opacity:0";
        t.addEventListener("click", function () { t.style.opacity = "0"; });
        document.body.appendChild(t);
      }
      t.textContent = msg;
      requestAnimationFrame(function () { t.style.opacity = "1"; });
      clearTimeout(t.__timer);
      t.__timer = setTimeout(function () { t.style.opacity = "0"; }, ms || 5000);
    };
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
  }
  window.__sakinaToast = toast;

  function saveDiag(patch) {
    try {
      var d = JSON.parse(localStorage.getItem(DIAG_KEY) || "{}");
      for (var k in patch) d[k] = patch[k];
      localStorage.setItem(DIAG_KEY, JSON.stringify(d));
    } catch (_) {}
  }

  // ── فحص ذاتي عند بدء التشغيل: هل يصل الصوت فعلاً عبر الوكيل إلى مشغل WebView؟ ──
  function mediaSelfTest(force) {
    if (navigator.onLine === false) return Promise.resolve({ offline: true });
    var started = Date.now();
    return new Promise(function (resolve) {
      var a = document.createElement("audio");
      a.preload = "metadata";
      a.muted = true;
      var done = false;
      function finish(ok, why) {
        if (done) return;
        done = true;
        try { srcDesc.set.call(a, ""); } catch (_) {}
        resolve({ ok: ok, why: why, ms: Date.now() - started });
      }
      a.addEventListener("loadedmetadata", function () { finish(true); });
      a.addEventListener("error", function () { finish(false, "media error " + (a.error && a.error.code)); });
      setTimeout(function () { finish(false, "timeout"); }, 20000);
      srcDesc.set.call(a, mediaProxyUrl(TEST_URL)); // دون المرور بمنطق الوضع: نختبر الوكيل نفسه
      a.load();
    }).then(function (res) {
      saveDiag({ selfTest: res, selfTestAt: Date.now() });
      if (res.ok) {
        if (mediaMode === "direct") setMediaMode("proxy", "عاد الوكيل للعمل");
        return res;
      }
      return decide(TEST_URL).then(function (d) { res.decision = d; return res; });
    });
  }
  window.__sakinaMediaSelfTest = mediaSelfTest;
  window.addEventListener("load", function () { setTimeout(function () { mediaSelfTest().catch(function () {}); }, 2500); });

  // ── وضع الأداء للهاتف ──
  // الواجهة مصممة لشاشات الحاسوب: 7 طبقات ضبابية (backdrop-filter) وعدة رسوم متحركة
  // بملء الشاشة. على الهواتف (كثافة بكسل 2.5–3.5×) يثقل هذا الرسم حتى يتجمد التطبيق.
  // 1) إلغاء الضبابية الزجاجية مع تعتيم خفيف للألواح بدلاً منها.
  // 2) تحديد كل الرسوم المتحركة بـ 30 إطاراً في الثانية بدل 60.
  var perfCss = document.createElement("style");
  perfCss.id = "sakina-android-perf";
  perfCss.textContent =
    "*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}" +
    // دون ضبابية نزيد عتامة طبقة الزجاج قليلاً (glass3d.css) ليبقى النص واضحاً فوق الخلفية المتحركة
    "body.glass-dark{--g3-tint:rgba(10,16,34,.66)}" +
    "body.glass-light{--g3-tint:rgba(255,255,255,.6)}" +
    "body.glass-dark .freq-controls{background-color:rgba(10,16,34,.78)!important}" +
    "body.glass-light .freq-controls{background-color:rgba(255,255,255,.75)!important}" +
    // السبب الأكبر للتجمد: 4 دوائر زخرفية بضبابية 80px يتغير شكلها كل إطار.
    // الخلفية المتحركة (bgCanvas) ترسم دوائر لونية مشابهة بتكلفة أقل بكثير.
    "#morphing-blobs{display:none!important}" +
    // لمعات زجاجية تعيد رسم لوحات بملء الشاشة باستمرار
    ".stage::after,.settings-panel::after,.audio-processor-panel::after,#azkarPanel::after{animation:none!important;opacity:0!important}" +
    ".prayer-chip.active{animation:none!important}";
  (document.head || document.documentElement).appendChild(perfCss);

  (function throttleAnimationFrames() {
    var nativeRaf = window.requestAnimationFrame.bind(window);
    var nativeCaf = window.cancelAnimationFrame.bind(window);
    var MIN_INTERVAL = 1000 / 30 - 2;
    var queue = new Map();
    var nextId = 1;
    var pending = 0;
    var last = 0;
    function flush(ts) {
      pending = 0;
      if (ts - last < MIN_INTERVAL) { pending = nativeRaf(flush); return; }
      last = ts;
      var batch = queue;
      queue = new Map();
      batch.forEach(function (cb) { try { cb(ts); } catch (e) { setTimeout(function () { throw e; }); } });
    }
    window.requestAnimationFrame = function (cb) {
      var id = nextId++;
      queue.set(id, cb);
      if (!pending) pending = nativeRaf(flush);
      return id;
    };
    window.cancelAnimationFrame = function (id) {
      queue.delete(id);
      if (!queue.size && pending) { nativeCaf(pending); pending = 0; }
    };
  })();

  // ── عرض الأخطاء على الشاشة (للتشخيص على الهاتف) ──
  var shownErrors = 0;
  function showError(msg) {
    try {
      console.error("[سكينة]", msg);
      var list = JSON.parse(localStorage.getItem("sakina_android_errors") || "[]");
      list.unshift(new Date().toISOString().slice(11, 19) + " " + String(msg).slice(0, 300));
      localStorage.setItem("sakina_android_errors", JSON.stringify(list.slice(0, 30)));
    } catch (_) {}
    // في النسخة العادية تُسجَّل الأخطاء بصمت؛ تظهر على الشاشة فقط في وضع التشخيص (sakina_debug=1)
    var debug = false;
    try { debug = localStorage.getItem("sakina_debug") === "1"; } catch (_) {}
    if (!debug || shownErrors++ > 4 || !document.body) return;
    var box = document.getElementById("sakina-error-box");
    if (!box) {
      box = document.createElement("div");
      box.id = "sakina-error-box";
      box.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;max-height:35vh;overflow:auto;" +
        "background:rgba(120,0,0,.92);color:#fff;font:12px/1.4 monospace;padding:8px 10px;border-radius:8px;direction:ltr;text-align:left";
      box.title = "اضغط للإغلاق";
      box.addEventListener("click", function () { box.remove(); });
      document.body.appendChild(box);
    }
    var line = document.createElement("div");
    line.textContent = "⚠ " + msg;
    box.appendChild(line);
  }
  window.addEventListener("error", function (e) {
    if (e && e.message) showError(e.message + " @ " + (e.filename || "").split("/").pop() + ":" + e.lineno);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    showError("Promise: " + ((r && (r.message || r)) || "unknown"));
  });

  // ── لا حاجة لعامل الخدمة: الملفات داخل التطبيق أصلاً ──
  if (navigator.serviceWorker) {
    try {
      navigator.serviceWorker.getRegistrations().then(function (regs) { regs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
      navigator.serviceWorker.register = function () { return new Promise(function () {}); };
    } catch (_) {}
  }

  // ── الأذان كإشعارات نظام (يعمل والتطبيق مغلق) ──
  var PRAYERS = [
    { key: "Fajr", ar: "الفجر" }, { key: "Dhuhr", ar: "الظهر" }, { key: "Asr", ar: "العصر" },
    { key: "Maghrib", ar: "المغرب" }, { key: "Isha", ar: "العشاء" },
  ];
  var VOICES = { makkah: 1, alafasy: 1, refaat: 1, qatami: 1 };
  var CHANNEL_PREFIX = "adhan_";

  function plugin(name) {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[name];
  }

  function currentVoice() {
    try {
      var s = JSON.parse(localStorage.getItem("prayerAppSettings") || "{}");
      if (s.adhanSound === "none") return "none";
      return VOICES[s.adhanSound] ? s.adhanSound : "makkah";
    } catch (_) { return "makkah"; }
  }

  var LOC_COORDS = {
    Riyadh: [24.71, 46.68], Makkah: [21.39, 39.86], Madinah: [24.47, 39.60],
    Jeddah: [21.49, 39.19], Dammam: [26.42, 50.09], Dubai: [25.20, 55.27],
    Cairo: [30.04, 31.24], London: [51.51, -0.13], NewYork: [40.71, -74.01],
  };
  var ACTIVE_CAL_SUFFIX_KEY = "sakina_active_cal_suffix";
  var LAST_TZ_KEY = "sakina_last_tz_offset";

  function expectedCalendarSuffix() {
    try {
      var s = JSON.parse(localStorage.getItem("prayerAppSettings") || "{}");
      var method = s.method != null ? String(s.method) : "4";
      if (s.location === "custom") {
        var clat = parseFloat(s.customLat);
        var clng = parseFloat(s.customLng);
        if (!isNaN(clat) && !isNaN(clng)) return clat.toFixed(2) + "_" + clng.toFixed(2) + "_" + method;
      } else if (s.location && s.location !== "auto" && LOC_COORDS[s.location]) {
        var c = LOC_COORDS[s.location];
        return c[0].toFixed(2) + "_" + c[1].toFixed(2) + "_" + method;
      }
      var saved = localStorage.getItem(ACTIVE_CAL_SUFFIX_KEY);
      if (saved) return saved;
    } catch (_) {}
    return null;
  }

  // أحدث تقويم شهري للموقع وطريقة الحساب الفعالة فقط (prayerCalendar_YYYY-M_lat_lng_method)
  function savedCalendars() {
    var all = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      var mm = /^prayerCalendar_(\d{4})-(\d{1,2})_(-?[\d.]+_-?[\d.]+_\d+)$/.exec(k || "");
      if (mm) all.push({ key: k, y: +mm[1], m: +mm[2], suffix: mm[3] });
    }
    if (!all.length) return all;
    var activeSuffix = expectedCalendarSuffix();
    if (activeSuffix) {
      var matched = all.filter(function (c) { return c.suffix === activeSuffix; });
      if (matched.length) return matched;
    }
    var latest = all.slice().sort(function (a, b) { return (b.y * 12 + b.m) - (a.y * 12 + a.m); })[0];
    return all.filter(function (c) { return c.suffix === latest.suffix; });
  }

  function upcomingPrayers(days) {
    var now = new Date();
    var horizon = new Date(now.getTime() + days * 86400000);
    var out = [];
    var seen = {};
    savedCalendars().forEach(function (cal) {
      var data;
      try { data = JSON.parse(localStorage.getItem(cal.key)); } catch (_) { return; }
      if (!Array.isArray(data)) return;
      data.forEach(function (day, idx) {
        PRAYERS.forEach(function (pr) {
          var t = day && day.timings && day.timings[pr.key];
          var hm = /(\d{1,2}):(\d{2})/.exec(t || "");
          if (!hm) return;
          var at = new Date(cal.y, cal.m - 1, idx + 1, +hm[1], +hm[2], 0, 0);
          var id = cal.y * 1000000 + cal.m * 10000 + (idx + 1) * 100 + PRAYERS.indexOf(pr);
          if (at > now && at <= horizon && !seen[id]) { seen[id] = 1; out.push({ id: id, at: at, name: pr.ar }); }
        });
      });
    });
    return out.sort(function (a, b) { return a.at - b.at; }).slice(0, 60);
  }

  // جلب مواقيت الشهر التالي مسبقاً (بمهلة 6 ثوانٍ حتى لا يعلّق الجدولة)
  function ensureNextMonth() {
    var cals = savedCalendars();
    if (!cals.length) return Promise.resolve();
    var latest = cals.sort(function (a, b) { return (b.y * 12 + b.m) - (a.y * 12 + a.m); })[0];
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    var hasNext = cals.some(function (c) { return c.y === next.getFullYear() && c.m === next.getMonth() + 1; });
    if (hasNext) return Promise.resolve();
    var parts = /^prayerCalendar_\d{4}-\d{1,2}_(-?[\d.]+)_(-?[\d.]+)_(\d+)$/.exec(latest.key);
    if (!parts) return Promise.resolve();
    var url = "https://api.aladhan.com/v1/calendar/" + next.getFullYear() + "/" + String(next.getMonth() + 1).padStart(2, "0") +
      "?latitude=" + parts[1] + "&longitude=" + parts[2] + "&method=" + parts[3];
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return nativeFetch(url, ctl ? { signal: ctl.signal } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.code === 200 && Array.isArray(j.data)) {
          var key = "prayerCalendar_" + next.getFullYear() + "-" + (next.getMonth() + 1) + "_" + parts[1] + "_" + parts[2] + "_" + parts[3];
          Storage.prototype.setItem.call(localStorage, key, JSON.stringify(j.data));
        }
      })
      .catch(function () {})
      .then(function () { clearTimeout(timer); });
  }

  window.__sakinaExactAlarmStatus = "unknown";
  function refreshExactAlarmStatus() {
    var LN = plugin("LocalNotifications");
    if (!LN || !LN.checkExactNotificationSetting) return Promise.resolve("unknown");
    return LN.checkExactNotificationSetting().then(function (r) {
      var st = (r && r.exact_alarm) || "unknown";
      window.__sakinaExactAlarmStatus = st;
      return st;
    }).catch(function () { return "unknown"; });
  }
  window.__sakinaRequestExactAlarm = function () {
    var LN = plugin("LocalNotifications");
    if (!LN || !LN.changeExactNotificationSetting) return Promise.resolve("unknown");
    return LN.changeExactNotificationSetting()
      .then(function (r) {
        var st = (r && r.exact_alarm) || "unknown";
        window.__sakinaExactAlarmStatus = st;
        if (st === "granted") scheduleAdhan();
        return st;
      })
      .catch(function () { return "unknown"; });
  };

  var scheduling = false;
  function scheduleAdhan() {
    var LN = plugin("LocalNotifications");
    if (!LN || scheduling) return;
    scheduling = true;
    var voice = currentVoice();
    LN.checkPermissions().then(function (perm) {
      if (perm.display !== "granted") return LN.requestPermissions();
      return perm;
    }).then(function (perm) {
      window.__sakinaNativeAdhan = perm && perm.display === "granted" && voice !== "none";
      return ensureNextMonth();
    }).then(function () {
      return LN.getPending();
    }).then(function (pending) {
      var ids = (pending && pending.notifications || []).map(function (n) { return { id: n.id }; });
      return ids.length ? LN.cancel({ notifications: ids }) : null;
    }).then(function () {
      if (voice === "none") return null;
      var items = upcomingPrayers(14).map(function (p) {
        return {
          id: p.id,
          title: "حان الآن وقت صلاة " + p.name,
          body: "سَكينة — مواقيتك بهدوء",
          channelId: CHANNEL_PREFIX + voice,
          schedule: { at: p.at, allowWhileIdle: true },
          smallIcon: "ic_stat_sakina",
          extra: { prayer: p.name },
        };
      });
      return items.length ? LN.schedule({ notifications: items }) : null;
    }).catch(function (e) { console.warn("[سكينة] تعذر جدولة الأذان:", e); })
      .then(function () { scheduling = false; });
  }

  function checkBootOrTzReschedule() {
    try {
      var curTz = String(new Date().getTimezoneOffset());
      var prevTz = localStorage.getItem(LAST_TZ_KEY);
      localStorage.setItem(LAST_TZ_KEY, curTz);
      if (prevTz !== null && prevTz !== curTz) {
        scheduleAdhan();
        return;
      }
    } catch (_) {}
    var pb = plugin("SakinaPlayback");
    if (pb && pb.consumeRescheduleFlag) {
      pb.consumeRescheduleFlag().then(function (r) {
        if (r && r.needed) scheduleAdhan();
      }).catch(function () {});
    }
  }

  // ── الأذان والهاتف مقفل: استثناء سكينة من «تحسين البطارية» ──
  // كثير من الهواتف (شاومي، هواوي، أوبو، سامسونج) تؤخّر منبهات التطبيقات المقيّدة أو تلغيها حين تبقى
  // الشاشة مقفلة مدة طويلة. نسأل مرة (وكل 7 أيام على الأكثر إن رُفض) ونفتح طلب أندرويد مباشرة.
  window.__sakinaBatteryExempt = null;
  window.__sakinaRefreshBattery = function () {
    var P = plugin("SakinaScreen");
    if (!P || !P.batteryStatus) return Promise.resolve(null);
    return P.batteryStatus().then(function (r) {
      window.__sakinaBatteryExempt = !!(r && r.exempt);
      return window.__sakinaBatteryExempt;
    }).catch(function () { return null; });
  };
  window.__sakinaRequestBattery = function () {
    var P = plugin("SakinaScreen");
    if (!P || !P.requestBatteryExemption) return Promise.resolve();
    return P.requestBatteryExemption().catch(function () {});
  };
  function askBatteryExemptionOnce() {
    // لا نعرض الطلب فوق نافذة إذن الإشعارات: ننتظر حتى يُمنح إذن الإشعارات أولاً
    var LN = plugin("LocalNotifications");
    var notifReady = LN && LN.checkPermissions
      ? LN.checkPermissions().then(function (p) { return p && p.display === "granted"; }).catch(function () { return false; })
      : Promise.resolve(true);
    notifReady.then(function (ok) {
      if (!ok) return null;
      return window.__sakinaRefreshBattery();
    }).then(function (exempt) {
      if (exempt !== false) return;
      var last = Number(localStorage.getItem("sakina_battery_ask_at") || "0");
      if (Date.now() - last < 7 * 86400000) return;
      try { localStorage.setItem("sakina_battery_ask_at", String(Date.now())); } catch (_) {}
      if (confirm("ليصل الأذان في وقته والهاتف مقفل، اسمح لسكينة بالعمل دون قيود البطارية.\n\nفي الصفحة التالية اختر «السماح».")) {
        window.__sakinaRequestBattery();
      }
    });
  }

  function setupNative() {
    var LN = plugin("LocalNotifications");
    if (!LN) return;
    // قناة لكل صوت أذان؛ صوت القناة ثابت في أندرويد بعد إنشائها
    var channels = Object.keys(VOICES).map(function (v) {
      return LN.createChannel({
        id: CHANNEL_PREFIX + v,
        name: "الأذان — " + ({ makkah: "مكة", alafasy: "العفاسي", refaat: "محمد رفعت", qatami: "القطامي" })[v],
        description: "تنبيه دخول وقت الصلاة",
        importance: 5,
        visibility: 1,
        sound: "adhan_" + v + ".mp3",
        vibration: true,
      }).catch(function () {});
    });
    Promise.all(channels).then(function () {
      refreshExactAlarmStatus().then(function (st) {
        if (st === "denied") {
          var lastWarn = Number(localStorage.getItem("sakina_exact_warn_at") || "0");
          if (Date.now() - lastWarn > 3 * 86400000) {
            try { localStorage.setItem("sakina_exact_warn_at", String(Date.now())); } catch (_) {}
            toast("لتنبيه الأذان في وقته تماماً، فعّل إذن «المنبهات والتذكيرات» من 📥 ← فحص التشغيل.", 7500);
          }
        }
      });
      scheduleAdhan();
      checkBootOrTzReschedule();
      setTimeout(askBatteryExemptionOnce, 2500);
    });
    var App = plugin("App");
    if (App) App.addListener("resume", function () {
      refreshExactAlarmStatus();
      setTimeout(askBatteryExemptionOnce, 2500);
      scheduleAdhan();
      checkBootOrTzReschedule();
    });
    // إعادة الجدولة عند تحديث المواقيت أو تغيير صوت الأذان
    var origSet = Storage.prototype.setItem;
    var timer = null;
    Storage.prototype.setItem = function (k, v) {
      origSet.call(this, k, v);
      if (this === localStorage) {
        var calMatch = /^prayerCalendar_\d{4}-\d{1,2}_(-?[\d.]+_-?[\d.]+_\d+)$/.exec(k || "");
        if (calMatch) origSet.call(localStorage, ACTIVE_CAL_SUFFIX_KEY, calMatch[1]);
        if (calMatch || k === "prayerAppSettings") {
          clearTimeout(timer);
          timer = setTimeout(scheduleAdhan, 1500);
        }
      }
    };
  }

  window.__sakinaScheduleAdhan = scheduleAdhan; // لإعادة الجدولة يدوياً وللاختبار

  // ── إبقاء الشاشة مضاءة أثناء فتح التطبيق (افتراضياً: مفعّل) ──
  // كثير من الهواتف تطفئ الشاشة بعد 30 ثانية؛ والتطبيق ساعة صلاة تُترك ظاهرة.
  function keepScreen(on) {
    var P = plugin("SakinaScreen");
    if (P && P.keepOn) P.keepOn({ on: !!on }).catch(function () {});
  }
  function setupKeepScreen() {
    var on = localStorage.getItem("sakina_keep_screen") !== "0";
    keepScreen(on);
    var anchor = document.getElementById("use24hClock");
    var row = anchor && anchor.closest("label");
    if (!row || document.getElementById("sakinaKeepScreen")) return;
    var label = document.createElement("label");
    label.className = "toggle-row";
    label.innerHTML = '<input id="sakinaKeepScreen" type="checkbox" /><span>إبقاء الشاشة مضاءة أثناء فتح التطبيق</span>';
    row.parentNode.insertBefore(label, row.nextSibling);
    var box = label.querySelector("input");
    box.checked = on;
    box.addEventListener("change", function () {
      localStorage.setItem("sakina_keep_screen", box.checked ? "1" : "0");
      keepScreen(box.checked);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setupKeepScreen);
  else setupKeepScreen();

  // ── لون النافذة وشريطي النظام يتبع مظهر التطبيق (مضيء/مظلم) ──
  var lastDark = null;
  function syncNativeTheme() {
    if (!document.body) return;
    var dark = !document.body.classList.contains("glass-light");
    if (dark === lastDark) return;
    lastDark = dark;
    var P = plugin("SakinaScreen");
    if (P && P.theme) P.theme({ dark: dark }).catch(function () {});
  }
  document.addEventListener("DOMContentLoaded", function () {
    syncNativeTheme();
    new MutationObserver(syncNativeTheme).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  });

  // ── رقم الإصدار في نافذة «عن التطبيق» = إصدار تطبيق أندرويد المثبّت ──
  document.addEventListener("DOMContentLoaded", function () {
    var A = plugin("App");
    var el = document.querySelector(".about-version");
    if (!A || !A.getInfo || !el) return;
    A.getInfo().then(function (info) {
      var last = el.lastChild;
      if (last && last.nodeType === 3) last.textContent = " " + info.version + " (Android)";
    }).catch(function () {});
  });

  // ── ملء الشاشة على الهاتف ──
  // الصفحات تلجأ إلى window.open("sakina://toggle-fullscreen") حين لا يدعم المتصفح ملء الشاشة
  // (مسار نسخة ويندوز). على أندرويد نحوّله إلى الوضع الغامر: إخفاء شريطي الحالة والتنقل.
  try {
    Element.prototype.requestFullscreen = undefined;
    Element.prototype.webkitRequestFullscreen = undefined;
  } catch (_) {}
  function setImmersive(on) {
    window.__sakinaElectronFullscreen = !!on;
    try { sessionStorage.setItem("sakina_fullscreen", on ? "1" : "0"); } catch (_) {}
    var P = plugin("SakinaScreen");
    if (P && P.immersive) P.immersive({ on: !!on }).catch(function () {});
    window.dispatchEvent(new CustomEvent("sakina-fullscreen-change", { detail: { fullScreen: !!on } }));
  }
  var nativeOpen = window.open;
  window.open = function (url) {
    if (typeof url === "string" && url.indexOf("sakina://toggle-fullscreen") === 0) {
      setImmersive(!window.__sakinaElectronFullscreen);
      return null;
    }
    return nativeOpen.apply(window, arguments);
  };
  try {
    if (sessionStorage.getItem("sakina_fullscreen") === "1") {
      window.__sakinaElectronFullscreen = true;
      document.addEventListener("DOMContentLoaded", function () { setImmersive(true); });
    }
  } catch (_) {}

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setupNative);
  else setupNative();
})();
