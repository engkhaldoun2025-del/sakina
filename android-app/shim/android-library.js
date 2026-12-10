/*
 * سكينة لأندرويد — مكتبة التلاوات (3.9.6)
 * ---------------------------------------------------------------------
 * مكان واحد لتنزيل سور أي قارئ للاستماع دون إنترنت (مثل مجلد التنزيلات في نسخة ويندوز):
 *   • بحث عن القارئ (يتجاهل الهمزات والتشكيل، وبأي ترتيب للكلمات)
 *   • تنزيل كل السور أو سور مختارة، مع تقدّم لكل سورة وسبب واضح لأي فشل
 *   • قائمة المحفوظ: الحجم، التشغيل، الحذف، والمساحة المتبقية
 *   • «فحص التشغيل»: تشخيص اتصال الصوت على هذا الهاتف
 * الملفات تُحفظ داخل التطبيق بنفس الأسماء التي يقرؤها المشغل، فتُشغَّل تلقائياً دون إنترنت.
 * يُحقن في index.html فقط عند تجهيز www (scripts/prepare-www.cjs).
 */
(function () {
  "use strict";
  if (!window.__sakinaAndroid) return;

  var API = function () { return window.__sakinaRadioApi; };
  var CONCURRENCY = 2;
  var state = { view: "list", query: "", station: null, selected: {}, cache: {}, cacheBytes: 0, free: 0 };
  var queue = [];            // [{st, n, name, url}]
  var running = 0;
  var cancelTokens = {};     // name -> true when removed while queued/downloading
  var progress = {};         // name -> {status, error, size}
  var root, body, titleEl, tabs;

  // ═══════════════ أدوات ═══════════════
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function mb(bytes) { return (bytes / 1048576).toFixed(bytes > 104857600 ? 0 : 1) + " م.ب"; }
  function getJson(url) { return fetch(url, { cache: "no-store" }).then(function (r) { return r.json(); }); }
  function stations() {
    var api = API();
    if (!api) return [];
    return api.stations().map(function (st, idx) { return { st: st, idx: idx }; })
      .filter(function (x) { return api.isSurahFolder(x.st); });
  }
  function savedCountFor(st) {
    var api = API(), n = 0;
    api.surahList(st).forEach(function (s) { if (state.cache[api.cacheName(st, s)]) n++; });
    return n;
  }

  function refreshCache() {
    return getJson("/__cachelist").then(function (d) {
      state.cache = {};
      (d.files || []).forEach(function (f) { state.cache[f.name] = f.size; });
      state.cacheBytes = d.bytes || 0;
      state.free = d.free || 0;
    }).catch(function () {});
  }

  // ═══════════════ التنزيل ═══════════════
  function enqueue(st, list) {
    var api = API();
    list.forEach(function (n) {
      var name = api.cacheName(st, n);
      delete cancelTokens[name];
      if (state.cache[name] || queue.some(function (q) { return q.name === name; }) || (progress[name] && progress[name].status === "caching")) return;
      progress[name] = { status: "queued" };
      queue.push({ st: st, n: n, name: name, url: api.surahUrl(st, n) });
    });
    pump();
    render();
  }

  function pump() {
    while (running < CONCURRENCY && queue.length) {
      var job = queue.shift();
      if (cancelTokens[job.name]) { delete progress[job.name]; continue; }
      running++;
      runJob(job).then(function () { running--; pump(); render(); });
    }
  }

  function runJob(job) {
    progress[job.name] = { status: "caching", size: 0 };
    return fetch("/cache-audio?url=" + encodeURIComponent(job.url) + "&name=" + encodeURIComponent(job.name), { method: "POST" })
      .then(function (r) {
        if (!r.ok && r.status !== 202) {
          return r.json().catch(function () { return {}; }).then(function (errBody) {
            throw new Error(errBody.error || ("HTTP " + r.status));
          });
        }
        var end = Date.now() + 240000;
        return new Promise(function (resolve) {
          (function poll() {
            if (cancelTokens[job.name]) {
              delete progress[job.name];
              fetch("/__cachedelete?name=" + encodeURIComponent(job.name)).catch(function () {});
              return resolve();
            }
            getJson("/download-status?url=cache&name=" + encodeURIComponent(job.name)).then(function (d) {
              if (cancelTokens[job.name]) {
                delete progress[job.name];
                fetch("/__cachedelete?name=" + encodeURIComponent(job.name)).catch(function () {});
                return resolve();
              }
              if (d.status === "cached") {
                progress[job.name] = { status: "cached" };
                state.cache[job.name] = d.size || 1;
                state.cacheBytes += d.size || 0;
                checkPackage(job.st);
                return resolve();
              }
              if (d.status === "error") { progress[job.name] = { status: "error", error: d.error }; return resolve(); }
              if (Date.now() > end) { progress[job.name] = { status: "error", error: "انتهت المهلة" }; return resolve(); }
              progress[job.name] = { status: "caching", size: d.size || 0 };
              renderProgressOnly();
              setTimeout(poll, 700);
            }).catch(function (e) { progress[job.name] = { status: "error", error: String(e && e.message || e) }; resolve(); });
          })();
        });
      })
      .catch(function (e) { progress[job.name] = { status: "error", error: String(e && e.message || e) }; });
  }

  function checkPackage(st) {
    var api = API();
    var list = api.surahList(st);
    var saved = savedCountFor(st);
    if (saved >= list.length) api.markPackage(st, { status: "ready", progress: 100, updatedAt: Date.now() });
  }

  function remove(st, list, removeAllForReciter) {
    var api = API();
    var names = {};
    list.forEach(function (n) {
      var name = api.cacheName(st, n);
      names[name] = true;
      cancelTokens[name] = true;
      delete progress[name];
    });
    queue = queue.filter(function (q) { return !names[q.name]; });
    var req;
    if (removeAllForReciter && api.cachePrefix) {
      var pfx = api.cachePrefix(st);
      req = pfx && pfx.length >= 8
        ? fetch("/__cachedelete?prefix=" + encodeURIComponent(pfx)).catch(function () {})
        : Promise.all(Object.keys(names).map(function (name) {
            return fetch("/__cachedelete?name=" + encodeURIComponent(name)).catch(function () {});
          }));
    } else {
      req = Promise.all(Object.keys(names).map(function (name) {
        return fetch("/__cachedelete?name=" + encodeURIComponent(name)).catch(function () {});
      }));
    }
    return Promise.resolve(req).then(refreshCache).then(function () {
      api.markPackage(st, { status: "none", progress: 0, updatedAt: Date.now() });
      render();
    });
  }

  // ═══════════════ الواجهة ═══════════════
  function injectStyles() {
    if (document.getElementById("sakina-lib-css")) return;
    var css = el("style");
    css.id = "sakina-lib-css";
    css.textContent = [
      "#sakinaLib{position:fixed;inset:0;z-index:10050;display:none;flex-direction:column;background:#060a16;color:#f4ecd8;font-family:'Almarai','Cairo','Tajawal',sans-serif;direction:rtl;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}",
      "body.glass-light #sakinaLib{background:#f8f6f0;color:#1d2433}",
      "#sakinaLib.open{display:flex}",
      "#sakinaLib .lib-head{display:flex;align-items:center;gap:10px;padding:14px 14px 8px}",
      "#sakinaLib .lib-title{flex:1;font-size:18px;font-weight:700;color:#d4af37;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "#sakinaLib button{font-family:inherit;cursor:pointer}",
      "#sakinaLib .lib-x{width:42px;height:42px;border-radius:50%;border:1px solid rgba(212,175,55,.45);background:rgba(212,175,55,.12);color:inherit;font-size:20px}",
      "#sakinaLib .lib-tabs{display:flex;gap:6px;padding:0 14px 10px}",
      "#sakinaLib .lib-tab{flex:1;padding:9px 6px;border-radius:12px;border:1px solid rgba(212,175,55,.3);background:transparent;color:inherit;font-size:14px}",
      "#sakinaLib .lib-tab.on{background:#d4af37;color:#1a1400;font-weight:700}",
      "#sakinaLib .lib-body{flex:1;overflow:auto;padding:0 14px 20px;-webkit-overflow-scrolling:touch}",
      "#sakinaLib input.lib-search{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:14px;border:2px solid rgba(212,175,55,.6);background:rgba(255,255,255,.08);color:inherit;font:16px 'Almarai','Cairo',sans-serif;margin-bottom:10px;direction:rtl}",
      "#sakinaLib .lib-row{display:flex;align-items:center;gap:10px;padding:11px 10px;border-bottom:1px solid rgba(212,175,55,.15)}",
      "#sakinaLib .lib-row .info{flex:1;min-width:0}",
      "#sakinaLib .lib-row .name{font-size:15px;font-weight:700}",
      "#sakinaLib .lib-row .sub{font-size:12px;opacity:.7;margin-top:2px}",
      "#sakinaLib .lib-btn{padding:8px 11px;border-radius:10px;border:1px solid rgba(212,175,55,.55);background:rgba(212,175,55,.14);color:inherit;font-size:13px;white-space:nowrap}",
      "#sakinaLib .lib-btn.gold{background:#d4af37;color:#1a1400;font-weight:700}",
      "#sakinaLib .lib-btn.red{border-color:rgba(220,80,80,.6);background:rgba(220,80,80,.14)}",
      "#sakinaLib .lib-bar{height:6px;border-radius:4px;background:rgba(212,175,55,.18);overflow:hidden;margin-top:6px}",
      "#sakinaLib .lib-bar i{display:block;height:100%;background:#d4af37;transition:width .3s}",
      "#sakinaLib .lib-actions{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 12px}",
      "#sakinaLib .lib-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}",
      "#sakinaLib .lib-s{display:flex;align-items:center;gap:6px;padding:9px 8px;border-radius:10px;border:1px solid rgba(212,175,55,.22);font-size:13px;user-select:none}",
      "#sakinaLib .lib-s.sel{border-color:#d4af37;background:rgba(212,175,55,.16)}",
      "#sakinaLib .lib-s .st{margin-inline-start:auto;font-size:13px}",
      "#sakinaLib .lib-s .play{border:0;background:transparent;color:#d4af37;font-size:16px;padding:0 2px}",
      "#sakinaLib .lib-note{font-size:13px;opacity:.85;line-height:1.7;margin:6px 0 12px}",
      "#sakinaLib .lib-err{color:#ff8a80;font-size:12px}",
      "#sakinaLib pre{white-space:pre-wrap;direction:ltr;text-align:left;font-size:12px;background:rgba(0,0,0,.25);padding:10px;border-radius:10px}",
      ".radio-lib-btn{font-size:16px}",
    ].join("\n");
    document.head.appendChild(css);
  }

  function build() {
    if (root) return;
    injectStyles();
    root = el("div");
    root.id = "sakinaLib";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    var head = el("div", "lib-head");
    var back = el("button", "lib-x", "→");
    back.title = "رجوع";
    back.addEventListener("click", function () { if (state.view === "detail") { state.view = "list"; render(); } else close(); });
    titleEl = el("div", "lib-title", "مكتبة التلاوات");
    var x = el("button", "lib-x", "✕");
    x.title = "إغلاق";
    x.addEventListener("click", close);
    head.appendChild(back); head.appendChild(titleEl); head.appendChild(x);
    tabs = el("div", "lib-tabs");
    [["list", "القرّاء"], ["saved", "المحفوظ"], ["diag", "فحص التشغيل"]].forEach(function (t) {
      var b = el("button", "lib-tab", t[1]);
      b.dataset.v = t[0];
      b.addEventListener("click", function () { state.view = t[0]; render(); });
      tabs.appendChild(b);
    });
    body = el("div", "lib-body");
    root.appendChild(head); root.appendChild(tabs); root.appendChild(body);
    document.body.appendChild(root);
  }

  function open(station) {
    build();
    root.classList.add("open");
    state.view = station ? "detail" : (state.view === "detail" ? "list" : state.view);
    if (station) { state.station = station; state.selected = {}; }
    render();
    refreshCache().then(render);
  }
  function close() { if (root) root.classList.remove("open"); }
  window.__sakinaOpenLibrary = open;

  function render() {
    if (!root || !root.classList.contains("open")) return;
    Array.prototype.forEach.call(tabs.children, function (b) {
      b.classList.toggle("on", b.dataset.v === state.view || (state.view === "detail" && b.dataset.v === "list"));
    });
    if (state.view === "detail" && state.station) return renderDetail();
    if (state.view === "saved") return renderSaved();
    if (state.view === "diag") return renderDiag();
    renderList();
  }
  var progressTimer = null;
  function renderProgressOnly() {
    if (progressTimer) return;
    progressTimer = setTimeout(function () { progressTimer = null; if (state.view === "detail") render(); }, 600);
  }

  function renderList() {
    titleEl.textContent = "مكتبة التلاوات";
    var api = API();
    var keep = body.querySelector("input.lib-search");
    body.innerHTML = "";
    var search = keep || el("input", "lib-search");
    if (!keep) {
      search.type = "search";
      search.placeholder = "🔍 ابحث عن قارئ (مثل: العفاسي، ماهر، الدوسري)";
      search.autocomplete = "off";
      search.value = state.query;
      var t = null;
      search.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { state.query = search.value; renderListRows(); }, 150); });
      search.addEventListener("keydown", function (e) { e.stopPropagation(); });
    }
    body.appendChild(search);
    var note = el("div", "lib-note", "نزّل سور أي قارئ مرة واحدة، فتُشغَّل بعدها من الهاتف دون إنترنت. المساحة المستخدمة: " + mb(state.cacheBytes) + (state.free ? " — المتاح: " + mb(state.free) : ""));
    body.appendChild(note);
    var rows = el("div", "lib-rows");
    body.appendChild(rows);
    renderListRows();
    if (!api) rows.appendChild(el("div", "lib-note", "جارٍ تحميل قائمة القراء…"));
  }

  function renderListRows() {
    var rows = body.querySelector(".lib-rows");
    if (!rows) return;
    rows.innerHTML = "";
    var api = API();
    if (!api) return;
    var words = api.normalize(state.query).split(" ").filter(Boolean);
    var shown = 0;
    stations().forEach(function (x) {
      var st = x.st;
      var hay = api.normalize([st.name, api.title(st), st.nameEn, st.genre].filter(Boolean).join(" "));
      if (words.length && !words.every(function (w) { return hay.indexOf(w) !== -1; })) return;
      if (++shown > 250) return;
      var total = api.surahList(st).length;
      var saved = savedCountFor(st);
      var row = el("div", "lib-row");
      var info = el("div", "info");
      info.appendChild(el("div", "name", api.title(st)));
      info.appendChild(el("div", "sub", (api.genre(st) || "") + " — محفوظ " + saved + " من " + total));
      if (saved) { var bar = el("div", "lib-bar"); var i = el("i"); i.style.width = Math.round(saved / total * 100) + "%"; bar.appendChild(i); info.appendChild(bar); }
      row.appendChild(info);
      var btn = el("button", "lib-btn" + (saved >= total ? "" : " gold"), saved >= total ? "محفوظ ✓" : (saved ? "إكمال" : "تنزيل"));
      btn.addEventListener("click", function (e) { e.stopPropagation(); open(st); });
      row.appendChild(btn);
      row.addEventListener("click", function () { open(st); });
      rows.appendChild(row);
    });
    if (!shown) rows.appendChild(el("div", "lib-note", "لا يوجد قارئ بهذا الاسم. جرّب جزءاً من الاسم فقط (مثل «عفاس» أو «دوسر»)."));
  }

  function statusIcon(name) {
    if (state.cache[name]) return "✅";
    var p = progress[name];
    if (!p) return "";
    if (p.status === "queued") return "⏳";
    if (p.status === "caching") return p.size ? mb(p.size) : "⬇️";
    if (p.status === "error") return "⚠️";
    return "";
  }

  function renderDetail() {
    var api = API(), st = state.station;
    titleEl.textContent = api.title(st);
    body.innerHTML = "";
    var list = api.surahList(st);
    var saved = savedCountFor(st);
    var pending = list.filter(function (n) { var p = progress[api.cacheName(st, n)]; return p && (p.status === "queued" || p.status === "caching"); }).length;
    var errors = list.map(function (n) { var p = progress[api.cacheName(st, n)]; return p && p.status === "error" ? { n: n, e: p.error } : null; }).filter(Boolean);
    body.appendChild(el("div", "lib-note", (api.genre(st) || "") + "\nمحفوظ " + saved + " من " + list.length + (pending ? " — جارٍ تنزيل " + pending : "")));
    var bar = el("div", "lib-bar"); var bi = el("i"); bi.style.width = Math.round(saved / list.length * 100) + "%"; bar.appendChild(bi); body.appendChild(bar);
    var sel = Object.keys(state.selected).filter(function (k) { return state.selected[k]; }).map(Number);
    var acts = el("div", "lib-actions");
    acts.style.marginTop = "12px";
    function act(label, cls, fn) { var b = el("button", "lib-btn " + (cls || ""), label); b.addEventListener("click", fn); acts.appendChild(b); return b; }
    var missing = list.filter(function (n) { return !state.cache[api.cacheName(st, n)]; });
    if (missing.length) act("تنزيل الكل (" + missing.length + ")", "gold", function () { enqueue(st, missing); });
    if (sel.length) act("تنزيل المحدد (" + sel.length + ")", "gold", function () { enqueue(st, sel); state.selected = {}; render(); });
    act(sel.length === list.length ? "إلغاء التحديد" : "تحديد الكل", "", function () {
      var all = sel.length !== list.length; state.selected = {};
      if (all) list.forEach(function (n) { state.selected[n] = true; });
      render();
    });
    if (sel.length && sel.some(function (n) { return state.cache[api.cacheName(st, n)]; })) {
      act("حذف المحدد", "red", function () { if (confirm("حذف " + sel.length + " سورة محفوظة لهذا القارئ؟")) { state.selected = {}; remove(st, sel, false); } });
    } else if (saved) {
      act("حذف كل المحفوظ", "red", function () { if (confirm("حذف كل سور هذا القارئ المحفوظة (" + saved + ")؟")) remove(st, list, true); });
    }
    if (errors.length) act("إعادة المحاولة (" + errors.length + ")", "", function () { errors.forEach(function (x) { delete progress[api.cacheName(st, x.n)]; }); enqueue(st, errors.map(function (x) { return x.n; })); });
    act("▶ تشغيل", "", function () { var idx = api.stations().indexOf(st); close(); api.play(idx, sel[0] || list[0]); });
    body.appendChild(acts);
    if (errors.length) {
      var er = el("div", "lib-err", "تعذّر تنزيل " + errors.length + " سورة — السبب: " + errors[0].e);
      er.style.marginBottom = "10px";
      body.appendChild(er);
    }
    var grid = el("div", "lib-grid");
    list.forEach(function (n) {
      var name = api.cacheName(st, n);
      var cell = el("div", "lib-s" + (state.selected[n] ? " sel" : ""));
      cell.appendChild(el("span", "", (state.selected[n] ? "☑ " : "☐ ") + n + ". " + api.surahName(n)));
      cell.appendChild(el("span", "st", statusIcon(name)));
      if (state.cache[name]) {
        var pl = el("button", "play", "▶");
        pl.title = "تشغيل";
        pl.addEventListener("click", function (e) { e.stopPropagation(); close(); api.play(api.stations().indexOf(st), n); });
        cell.appendChild(pl);
      }
      var p = progress[name];
      if (p && p.status === "error") cell.title = p.error;
      cell.addEventListener("click", function () { state.selected[n] = !state.selected[n]; render(); });
      grid.appendChild(cell);
    });
    body.appendChild(grid);
  }

  function renderSaved() {
    titleEl.textContent = "التلاوات المحفوظة";
    var api = API();
    body.innerHTML = "";
    body.appendChild(el("div", "lib-note", "المستخدم: " + mb(state.cacheBytes) + (state.free ? " — المتاح على الهاتف: " + mb(state.free) : "")));
    var any = false;
    stations().forEach(function (x) {
      var saved = savedCountFor(x.st);
      if (!saved) return;
      any = true;
      var bytes = 0;
      api.surahList(x.st).forEach(function (n) { bytes += state.cache[api.cacheName(x.st, n)] || 0; });
      var row = el("div", "lib-row");
      var info = el("div", "info");
      info.appendChild(el("div", "name", api.title(x.st)));
      info.appendChild(el("div", "sub", saved + " سورة — " + mb(bytes)));
      row.appendChild(info);
      var b = el("button", "lib-btn", "إدارة");
      b.addEventListener("click", function (e) { e.stopPropagation(); open(x.st); });
      row.appendChild(b);
      row.addEventListener("click", function () { open(x.st); });
      body.appendChild(row);
    });
    if (!any) body.appendChild(el("div", "lib-note", "لا توجد تلاوات محفوظة بعد. اختر قارئاً من تبويب «القرّاء» ثم «تنزيل»."));
  }

  function renderDiag() {
    titleEl.textContent = "فحص التشغيل";
    body.innerHTML = "";
    var mode = window.__sakinaMediaMode ? window.__sakinaMediaMode() : "?";
    var exactStatus = window.__sakinaExactAlarmStatus || "unknown";
    var d = {};
    try { d = JSON.parse(localStorage.getItem("sakina_media_diag_v2") || "{}"); } catch (_) {}
    var exactLabel = exactStatus === "granted" ? "مفعّل ✓" : (exactStatus === "denied" ? "غير مفعّل ⚠️ (قد يتأخر الأذان)" : "غير معروف");
    var battery = window.__sakinaBatteryExempt;
    var batteryLabel = battery === true ? "دون قيود ✓" : (battery === false ? "مقيّد ⚠️ (قد يتأخر الأذان والهاتف مقفل)" : "غير معروف");
    body.appendChild(el("div", "lib-note",
      "طريقة تشغيل الصوت الحالية: " + (mode === "direct" ? "تشغيل مباشر (احتياطي — يعمل دون محلل الترددات)" : "عبر الوكيل الداخلي (مع محلل الترددات والمعادل)") +
      "\nإذن المنبهات الدقيقة للأذان: " + exactLabel +
      "\nالبطارية (للأذان والهاتف مقفل): " + batteryLabel +
      "\nالإنترنت: " + (navigator.onLine ? "متصل" : "غير متصل")));
    var acts = el("div", "lib-actions");
    var run = el("button", "lib-btn gold", "إعادة الفحص الآن");
    var out = el("pre", "", JSON.stringify(d, null, 2));
    run.addEventListener("click", function () {
      run.disabled = true; run.textContent = "جارٍ الفحص…";
      if (window.__sakinaResetMediaMode) window.__sakinaResetMediaMode();
      else try { localStorage.removeItem("sakina_media_mode_v2"); } catch (_) {}
      (window.__sakinaMediaSelfTest ? window.__sakinaMediaSelfTest(true) : Promise.resolve({}))
        .then(function (r) {
          run.disabled = false; run.textContent = "إعادة الفحص الآن";
          renderDiag();
          var pre = body.querySelector("pre");
          if (pre) pre.textContent = JSON.stringify(r, null, 2);
          renderDiagSummary(r);
        })
        .catch(function (e) { run.disabled = false; run.textContent = "إعادة الفحص الآن"; out.textContent = String(e); });
    });
    acts.appendChild(run);
    if (exactStatus === "denied" && window.__sakinaRequestExactAlarm) {
      var exBtn = el("button", "lib-btn gold", "تفعيل المنبهات الدقيقة");
      exBtn.addEventListener("click", function () {
        window.__sakinaRequestExactAlarm().then(function () { renderDiag(); });
      });
      acts.appendChild(exBtn);
    }
    if (battery === false && window.__sakinaRequestBattery) {
      var batBtn = el("button", "lib-btn gold", "السماح بالعمل دون قيود البطارية");
      batBtn.addEventListener("click", function () {
        window.__sakinaRequestBattery().then(function () {
          setTimeout(function () { window.__sakinaRefreshBattery().then(renderDiag); }, 1500);
        });
      });
      acts.appendChild(batBtn);
    }
    var errs = el("button", "lib-btn", "سجل الأخطاء");
    errs.addEventListener("click", function () { try { out.textContent = (JSON.parse(localStorage.getItem("sakina_android_errors") || "[]")).join("\n") || "لا أخطاء مسجلة"; } catch (_) {} });
    acts.appendChild(errs);
    body.appendChild(acts);
    var sum = el("div", "lib-note lib-sum");
    body.appendChild(sum);
    body.appendChild(out);
    renderDiagSummary(d.selfTest ? { ok: d.selfTest.ok, decision: d.lastProbe ? { reason: d.lastProbe.error } : null } : null);
  }
  function renderDiagSummary(r) {
    var sum = body.querySelector(".lib-sum");
    if (!sum || !r) return;
    if (r.offline) sum.textContent = "الهاتف غير متصل بالإنترنت — التلاوات المحفوظة فقط تعمل الآن.";
    else if (r.ok) sum.textContent = "✅ الصوت يعمل عبر الوكيل الداخلي مع محلل الترددات.";
    else if (r.decision && r.decision.switched) sum.textContent = "⚠️ الوكيل الداخلي لا يعمل على هذا الهاتف (" + r.decision.reason + ") — تم التحويل للتشغيل المباشر والتلاوات تعمل.";
    else sum.textContent = "❌ تعذّر الوصول لخوادم التلاوات: " + ((r.decision && r.decision.reason) || r.why || "سبب غير معروف");
  }

  // ═══════════════ نقاط الدخول ═══════════════
  function addEntryButton() {
    var toggle = document.getElementById("radioListToggle");
    if (!toggle || document.getElementById("radioLibraryBtn")) return;
    var b = el("button", "radio-btn radio-lib-btn", "📥");
    b.id = "radioLibraryBtn";
    b.type = "button";
    b.title = "مكتبة التلاوات — تنزيل القرّاء للاستماع دون إنترنت";
    b.setAttribute("aria-label", b.title);
    b.addEventListener("click", function (e) { e.stopPropagation(); open(); });
    toggle.parentNode.insertBefore(b, toggle.nextSibling);
  }

  // زر «تنزيل» بجانب كل قارئ في قائمة الإذاعات يفتح صفحة هذا القارئ في المكتبة (اختيار السور ومتابعة التقدم)
  document.addEventListener("click", function (e) {
    var pkg = e.target && e.target.closest && e.target.closest(".station-package");
    if (!pkg) return;
    var item = pkg.closest(".radio-station-item");
    var api = API();
    var st = item && api && api.stations()[parseInt(item.dataset.idx, 10)];
    if (!st) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var overlay = document.getElementById("radioListOverlay");
    if (overlay) overlay.click();
    open(st);
  }, true);

  function init() { addEntryButton(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
