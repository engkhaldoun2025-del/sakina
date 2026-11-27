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
      if (method === "HEAD") return nativeFetch(mediaProxyUrl(q.get("url")), { method: "HEAD" });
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

  // ── الصوت: كل مصدر خارجي يمر بالوكيل الأصلي /__media (عنوان التطبيق نفسه) ──
  function mediaProxyUrl(remote) { return ORIGIN + "/__media?u=" + encodeURIComponent(remote); }
  function directMediaUrl(value) {
    if (typeof value !== "string" || !value) return value;
    var u = localPath(value);
    if (u) {
      if (u.pathname === "/proxy" && u.searchParams.get("url")) return mediaProxyUrl(u.searchParams.get("url"));
      return value; // ملف داخل التطبيق (الأذان) أو سورة محفوظة /quran/
    }
    if (/^https?:\/\//i.test(value)) return mediaProxyUrl(value);
    return value;
  }
  var srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
  if (srcDesc && srcDesc.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get: srcDesc.get,
      set: function (v) { srcDesc.set.call(this, directMediaUrl(v)); },
    });
  }
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLMediaElement && String(name).toLowerCase() === "src") value = directMediaUrl(value);
    return origSetAttr.call(this, name, value);
  };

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

  // أحدث تقويم شهري حفظه التطبيق (prayerCalendar_YYYY-M_lat_lng_method)
  function savedCalendars() {
    var list = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      var mm = /^prayerCalendar_(\d{4})-(\d{1,2})_/.exec(k || "");
      if (mm) list.push({ key: k, y: +mm[1], m: +mm[2] });
    }
    return list;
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

  // جلب مواقيت الشهر التالي مسبقاً (بنفس الموقع والطريقة) حتى لا يتوقف الأذان بنهاية الشهر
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
    return nativeFetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.code === 200 && Array.isArray(j.data)) {
        var key = "prayerCalendar_" + next.getFullYear() + "-" + (next.getMonth() + 1) + "_" + parts[1] + "_" + parts[2] + "_" + parts[3];
        Storage.prototype.setItem.call(localStorage, key, JSON.stringify(j.data));
      }
    }).catch(function () {});
  }

  var scheduling = false;
  function scheduleAdhan() {
    var LN = plugin("LocalNotifications");
    if (!LN || scheduling) return;
    scheduling = true;
    var voice = currentVoice();
    ensureNextMonth().then(function () {
      return LN.checkPermissions();
    }).then(function (perm) {
      if (perm.display !== "granted") return LN.requestPermissions();
      return perm;
    }).then(function (perm) {
      window.__sakinaNativeAdhan = perm && perm.display === "granted" && voice !== "none";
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
      // التنبيهات الدقيقة (أندرويد 12+) ضرورية ليصل الأذان في وقته تماماً
      if (LN.checkExactNotificationSetting) {
        LN.checkExactNotificationSetting().then(function (r) {
          if (r && r.exact_alarm && r.exact_alarm !== "granted" && !localStorage.getItem("sakina_exact_asked")) {
            localStorage.setItem("sakina_exact_asked", "1");
            if (confirm("ليصل الأذان في وقته تماماً، اسمح لسكينة بـ«المنبهات والتذكيرات» في الصفحة التالية.")) {
              LN.changeExactNotificationSetting().catch(function () {});
            }
          }
        }).catch(function () {});
      }
      scheduleAdhan();
    });
    var App = plugin("App");
    if (App) App.addListener("resume", scheduleAdhan);
    // إعادة الجدولة عند تحديث المواقيت أو تغيير صوت الأذان
    var origSet = Storage.prototype.setItem;
    var timer = null;
    Storage.prototype.setItem = function (k, v) {
      origSet.call(this, k, v);
      if (this === localStorage && (/^prayerCalendar_/.test(k) || k === "prayerAppSettings")) {
        clearTimeout(timer);
        timer = setTimeout(scheduleAdhan, 1500);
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
