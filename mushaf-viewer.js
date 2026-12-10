(() => {
"use strict";

const TOTAL_PAGES = 604;
const LS_KEY_PAGE = "mushafLastPage";
const LS_KEY_BOOKMARKS = "mushafBookmarks";
const LS_KEY_SETTINGS = "mushafSettings";
const QURAN_DATA_URL = "quran-mushaf/metadata/shared/quran.json";
const META_DIR = "quran-mushaf/metadata/";
const TAFSEER_API = "/api/tafseer/";
const FLIP_SOUND = "quran-mushaf/assets/sounds/page-flip-sound.mp3";

let state = {
  page: 1,
  riwaya: "hafs",
  theme: "dark",
  contrast: 1,
  fontSize: 16,
  flipSound: true,
  keepAwake: true,
};

let quranData = [];
let surahData = [], chapterData = [], thumnData = [];
let pageVerses = {};
let bookmarks = [];
let tafseerCache = {};
let currentTafseerBook = "muyassar";
let dataReady = false;
let metadataError = false;

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function normalizeArabicSearch(text) {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0615-\u061A\u08F0-\u08FF\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

function log(msg, ...args) {
  console.log(`[المصحف] ${msg}`, ...args);
}

function loadJSON(url) {
  return fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
}

function saveState() {
  try { localStorage.setItem(LS_KEY_SETTINGS, JSON.stringify(state)); } catch {}
}

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY_SETTINGS));
    if (s) Object.assign(state, s);
  } catch {}
  try {
    const b = JSON.parse(localStorage.getItem(LS_KEY_BOOKMARKS));
    if (Array.isArray(b)) bookmarks = b;
  } catch {}
  try {
    const p = parseInt(localStorage.getItem(LS_KEY_PAGE), 10);
    if (p >= 1 && p <= TOTAL_PAGES) state.page = p;
  } catch {}
}

async function loadMetadata() {
  metadataError = false;
  dataReady = false;
  try {
    [surahData, chapterData, thumnData, quranData] = await Promise.all([
      loadJSON(META_DIR + "surah.json"),
      loadJSON(META_DIR + "chapter.json"),
      loadJSON(META_DIR + "thumn.json"),
      loadJSON(QURAN_DATA_URL),
    ]);
    log(`Loaded ${surahData.length} surahs, ${chapterData.length} juzs, ${thumnData.length} thumns, ${quranData.length} verses`);
    indexQuranData();
    dataReady = true;
  } catch (e) {
    metadataError = true;
    log("Metadata load failed:", e);
  }
}

function indexQuranData() {
  pageVerses = {};
  for (const v of quranData) {
    const p = v.page_id;
    if (!pageVerses[p]) pageVerses[p] = [];
    v._searchNorm = normalizeArabicSearch(v.standard || v.uthmani || "");
    pageVerses[p].push(v);
  }
  log(`Indexed ${Object.keys(pageVerses).length} pages`);
}

function getSurahByPage(page) {
  if (!surahData.length) return null;
  let found = surahData[0];
  for (const s of surahData) {
    if (s.startingPage <= page) found = s;
    else break;
  }
  return found || null;
}

function getJuzByPage(page) {
  if (!chapterData.length) return null;
  let found = chapterData[0];
  for (const c of chapterData) {
    if (c.startingPage <= page) found = c;
    else break;
  }
  return found || null;
}

function getThumnByPage(page) {
  if (!thumnData.length) return null;
  let found = thumnData[0];
  for (const t of thumnData) {
    if (t.startingPage <= page) found = t;
    else break;
  }
  return found ? { hizb: found.hizb_number, thumn: found.thumn } : null;
}

function getSurahByNumber(num) {
  return surahData.find(s => s.number === num);
}

/* ─── Colored Tashkeel ─── */
function colorTashkeel(text) {
  // Wrap each diacritic mark in a colored span
  var d = /[\u064B-\u0652\u0670\u06D6-\u06ED\u0615-\u061A\u08F0-\u08FF]/g;
  var r = '', i = 0, m;
  while ((m = d.exec(text)) !== null) {
    r += text.substring(i, m.index) + '<span class="t">' + m[0] + '</span>';
    i = d.lastIndex;
  }
  r += text.substring(i);
  return r;
}

/* ─── Page Rendering (Flowing Text Layout) ─── */
function renderPage(page) {
  state.page = page;
  const container = $("#pageContent");
  const overlay = $("#loadingOverlay");
  if (!container) return;

  if (!dataReady) {
    if (metadataError) {
      if (overlay) overlay.style.display = "none";
      container.innerHTML =
        '<div class="mushaf-page contrast-adjusted" style="justify-content:center;align-items:center;text-align:center;gap:14px">' +
          '<p style="color:var(--accent-gold);font-size:1.15rem;font-weight:700">تعذر تحميل بيانات المصحف الشريف</p>' +
          '<p style="color:var(--text-muted);font-size:0.9rem">تحقق من توفر الملفات المحلية أو الاتصال بالشبكة ثم أعد المحاولة.</p>' +
          '<button type="button" id="mushafRetryLoadBtn" class="small-btn" style="padding:8px 20px;font-size:0.9rem">إعادة المحاولة</button>' +
        '</div>';
      const retryBtn = $("#mushafRetryLoadBtn");
      if (retryBtn) {
        retryBtn.addEventListener("click", async () => {
          if (overlay) overlay.style.display = "flex";
          await loadMetadata();
          if (dataReady) populateSurahs();
          renderPage(state.page);
        });
      }
      updateControls();
      return;
    }
    if (overlay) overlay.style.display = "flex";
    return;
  }

  if (overlay) overlay.style.display = "flex";

  const html = buildPageHTML(page);
  container.innerHTML = html;
  if (overlay) overlay.style.display = "none";

  updateInfo();
  updateControls();
  try { localStorage.setItem(LS_KEY_PAGE, String(page)); } catch {}

  // Attach click handler to verses for tafseer
  container.querySelectorAll(".ayah").forEach(el => {
    el.addEventListener("click", function (e) {
      e.stopPropagation();
      const sura = parseInt(this.dataset.sura, 10);
      const aya = parseInt(this.dataset.aya, 10);
      if (sura && aya) openTafseerForAyah(sura, aya);
    });
  });
}

function buildPageHTML(pageNum) {
  const verses = pageVerses[pageNum];
  if (!verses || !verses.length) {
    return '<div class="mushaf-page"><div style="text-align:center;padding:40px;color:var(--text-muted)">لا توجد آيات في هذه الصفحة</div></div>';
  }

  const parts = [];
  let lastSurah = 0;
  let lastJuz = 0;
  let firstVerse = true;

  // Page-top markers
  const juzStart = chapterData.find(j => j.startingPage === pageNum);
  if (juzStart) {
    parts.push('<div class="juz-marker"><span class="juz-icon">זּ</span><span class="juz-label">' + juzStart.name + '</span><span class="juz-icon">זּ</span></div>');
  }
  const thumnStart = thumnData.filter(function(t) { return t.startingPage === pageNum; });
  if (thumnStart.length) {
    parts.push('<div class="hizb-marker"><span class="hizb-icon">۞</span><span class="hizb-label">الحزب ' + thumnStart[0].hizb_number + ' — الربع ' + thumnStart[0].thumn + '</span></div>');
  }

  // Begin outer page wrapper (golden border, background)
  parts.push('<div class="mushaf-page contrast-adjusted">');

  // Begin flowing text container
  parts.push('<div class="mushaf-text">');

  for (var vi = 0; vi < verses.length; vi++) {
    var v = verses[vi];

    // Surah header (block-level break in text flow)
    if (v.sura_id !== lastSurah) {
      lastSurah = v.sura_id;
      var surah = getSurahByNumber(v.sura_id);
      if (surah) {
        parts.push('</div>');
        parts.push('<div class="surah-header">');
        parts.push('<span class="surah-title">سورة ' + surah.name + '</span>');
        parts.push('<span class="surah-sub">' + surah.englishNameTranslation + ' · ' + (surah.revelationType === 'Meccan' ? 'مكية' : 'مدنية') + ' · ' + surah.numberOfAyahs + ' آية</span>');
        parts.push('</div>');
        parts.push('<div class="mushaf-text">');
      }
    }

    // Inline juz marker
    if (v.juz_id !== lastJuz && lastJuz !== 0) {
      lastJuz = v.juz_id;
      var juz = chapterData[v.juz_id - 1];
      if (juz) {
        parts.push('</div><div class="juz-marker"><span class="juz-icon">זּ</span><span class="juz-label">' + juz.name + '</span><span class="juz-icon">זּ</span></div><div class="mushaf-text">');
      }
    }
    if (lastJuz === 0) lastJuz = v.juz_id;

    // Space between verses (except before first)
    if (!firstVerse) {
      parts.push(' <span class="vs"> </span> ');
    }
    firstVerse = false;

    // Verse as inline span with colored tashkeel
    var ayaNum = v.aya_id_display || String(v.aya_id);
    var verseText = colorTashkeel(v.uthmani || v.standard_full || v.standard);
    parts.push('<span class="ayah" data-sura="' + v.sura_id + '" data-aya="' + v.aya_id + '">');
    parts.push('<span class="at">' + verseText + '</span>');
    parts.push('<span class="vn"><span class="vsym">۝</span>' + ayaNum + '</span>');
    parts.push('</span>');

    // Sajdah marker after the verse
    if (isSajdahVerse(v.sura_id, v.aya_id)) {
      parts.push('</div><div class="sajdah-marker"><span class="sajdah-icon">۩</span><span class="sajdah-text">سجدة ' + getSajdahType(v.sura_id, v.aya_id) + '</span></div><div class="mushaf-text">');
    }
  }

  parts.push('</div>'); // close mushaf-text
  parts.push('</div>'); // close mushaf-page

  return parts.join('');
}

function isSajdahVerse(sura, aya) {
  var list = { 7:206, 13:15, 16:50, 17:109, 19:58, 22:18, 22:77, 25:60, 27:26, 32:15, 38:24, 41:38, 53:62, 84:21, 96:19 };
  return list[sura] === aya;
}

function getSajdahType(sura, aya) {
  return [13,16,17,19,22,25,27,32,38,41,53,84,96].indexOf(sura) >= 0 ? 'مستحبة' : 'واجبة';
}

function updateInfo() {
  const surah = getSurahByPage(state.page);
  const juz = getJuzByPage(state.page);
  const thumn = getThumnByPage(state.page);

  const sn = $("#surahNameDisplay");
  if (sn && surah) sn.textContent = surah.name;

  const pn = $("#pageNumberDisplay");
  if (pn) pn.textContent = state.page + " / " + TOTAL_PAGES;

  const jn = $("#juzNameDisplay");
  if (jn && juz) jn.textContent = juz.name;

  const hd = $("#hizbDisplay");
  if (hd) hd.textContent = thumn ? ("الحزب " + thumn.hizb + " - الربع " + thumn.thumn) : "";

  const pf = $("#progressFill");
  if (pf) pf.style.width = ((state.page / TOTAL_PAGES) * 100) + "%";

  const pt = $("#surahProgressText");
  if (pt && surah) {
    pt.textContent = "سورة " + surah.name + " [" + surah.number + "/114] — صفحة " + state.page;
  }

  const bmBtn = $("#bookmarkBtn");
  if (bmBtn) {
    const hasBm = bookmarks.indexOf(state.page) >= 0;
    bmBtn.classList.toggle("bookmarked", hasBm);
    bmBtn.title = hasBm ? "إزالة العلامة" : "إضافة علامة";
  }
}

function updateControls() {
  const prev = $("#prevBtn");
  const next = $("#nextBtn");
  if (prev) prev.style.opacity = state.page <= 1 ? "0.3" : "1";
  if (next) next.style.opacity = state.page >= TOTAL_PAGES ? "0.3" : "1";
  const pi = $("#pageInput");
  if (pi) pi.value = state.page;
}

function goTo(dest) {
  dest = Math.max(1, Math.min(TOTAL_PAGES, parseInt(dest, 10) || 1));
  if (dest === state.page) return;
  renderPage(dest);
}

function nextPage() { if (state.page < TOTAL_PAGES) goTo(state.page + 1); }
function prevPage() { if (state.page > 1) goTo(state.page - 1); }

function toggleBookmark() {
  const idx = bookmarks.indexOf(state.page);
  if (idx >= 0) bookmarks.splice(idx, 1);
  else bookmarks.push(state.page);
  bookmarks.sort((a, b) => a - b);
  try { localStorage.setItem(LS_KEY_BOOKMARKS, JSON.stringify(bookmarks)); } catch {}
  updateInfo();
  renderBookmarks();
  showToast(idx >= 0 ? "أزيلت العلامة" : "أضيفت العلامة");
}

function showToast(msg) {
  const c = $("#toastContainer");
  if (!c) return;
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { if (t.parentNode) t.remove(); }, 3000);
}

// ─── Sidebar / Index ───
function openSidebar() {
  const sb = $("#sidebar");
  if (!sb) return;
  sb.classList.remove("closed");
  sb.classList.add("open");
  renderSurahs();
  renderJuzs();
  renderBookmarks();
}

function closeSidebar() {
  const sb = $("#sidebar");
  if (!sb) return;
  sb.classList.remove("open");
  sb.classList.add("closed");
}

function renderSurahs(filter) {
  const c = $("#stSurahs");
  if (!c || !surahData.length) return;
  const items = filter
    ? surahData.filter(s => s.name.includes(filter) || s.englishName.toLowerCase().includes(filter.toLowerCase()))
    : surahData;
  c.innerHTML = items.map(s => {
    return `<button class="surah-item" data-page="${s.startingPage}">
      <span class="surah-num">${s.number}</span>
      <span class="surah-name">${s.name}</span>
      <span class="surah-meta">ص${s.startingPage} — ${s.numberOfAyahs} آية</span>
    </button>`;
  }).join("");
  c.querySelectorAll(".surah-item").forEach(el => {
    el.addEventListener("click", function () {
      goTo(parseInt(this.dataset.page, 10));
      closeSidebar();
    });
  });
}

function renderJuzs() {
  const c = $("#stJuzs");
  if (!c || !chapterData.length) return;
  c.innerHTML = chapterData.map(j => {
    const firstSurah = getSurahByPage(j.startingPage);
    return `<button class="surah-item" data-page="${j.startingPage}">
      <span class="surah-num">${j.number}</span>
      <span class="surah-name">${j.name}</span>
      <span class="surah-meta">صفحة ${j.startingPage}${firstSurah ? ' — ' + firstSurah.name : ''}</span>
    </button>`;
  }).join("");
  c.querySelectorAll(".surah-item").forEach(el => {
    el.addEventListener("click", function () {
      goTo(parseInt(this.dataset.page, 10));
      closeSidebar();
    });
  });
}

function renderBookmarks() {
  const c = $("#stBookmarks");
  if (!c) return;
  if (!bookmarks.length) {
    c.innerHTML = '<div class="no-items">لا توجد علامات مرجعية</div>';
    return;
  }
  c.innerHTML = bookmarks.map(p => {
    const s = getSurahByPage(p);
    return `<button class="bookmark-item" data-page="${p}">
      <span class="bm-page">صفحة ${p}</span>
      <span class="bm-surah">${s ? s.name : ''}</span>
    </button>`;
  }).join("");
  c.querySelectorAll(".bookmark-item").forEach(el => {
    el.addEventListener("click", function () {
      goTo(parseInt(this.dataset.page, 10));
      closeSidebar();
    });
  });
}

// ─── Tafseer ───
async function openTafseer() {
  const panel = $("#tafseerPanel");
  if (!panel) return;
  panel.classList.remove("closed");
  panel.classList.add("open");

  const surah = getSurahByPage(state.page);
  if (!surah) return;

  const title = $("#tafseerTitle");
  if (title) title.textContent = "تفسير سورة " + surah.name;

  const verse = $("#tafseerVerse");
  if (verse) verse.textContent = "الصفحة " + state.page + " — السورة " + surah.number;

  await loadTafseer(currentTafseerBook, surah.number, 1);
}

async function openTafseerForAyah(sura, aya) {
  const panel = $("#tafseerPanel");
  if (!panel) return;
  panel.classList.remove("closed");
  panel.classList.add("open");

  const surah = getSurahByNumber(sura);
  const title = $("#tafseerTitle");
  if (title) title.textContent = "تفسير الآية " + aya + " من سورة " + (surah ? surah.name : '');

  const verse = $("#tafseerVerse");
  if (verse) verse.textContent = "سورة " + sura + " — الآية " + aya;

  await loadTafseer(currentTafseerBook, sura, aya);

  // Scroll to the specific verse in tafseer
  setTimeout(() => {
    const content = $("#tafseerContent");
    if (content) {
      const target = content.querySelector(`[data-aya="${aya}"]`);
      if (target) target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, 200);
}

function closeTafseer() {
  const panel = $("#tafseerPanel");
  if (!panel) return;
  panel.classList.remove("open");
  panel.classList.add("closed");
}

async function loadTafseer(book, sura, aya) {
  const content = $("#tafseerContent");
  if (!content) return;
  content.innerHTML = '<p class="tafseer-placeholder">جاري تحميل التفسير...</p>';

  const requestKey = book + "/" + sura;
  content.dataset.request = requestKey;
  try {
    // منذ 3.9.2: ملف لكل سورة بدلاً من تحميل التفسير كاملاً (حتى 36 ميجابايت) لعرض سورة واحدة
    let verses = tafseerCache[requestKey];
    if (!verses) {
      const res = await fetch(TAFSEER_API + book + "/" + sura);
      if (res.status === 404) {
        verses = [];
      } else if (!res.ok) {
        const err = new Error("HTTP " + res.status);
        err.offline = res.status === 502;
        throw err;
      } else {
        verses = await res.json();
      }
      tafseerCache[requestKey] = verses;
    }
    if (content.dataset.request !== requestKey) return; // اختار المستخدم تفسيراً آخر أثناء التحميل
    if (!verses.length) {
      content.innerHTML = '<p class="tafseer-placeholder">لا يتوفر تفسير لهذه السورة</p>';
      renderTafseerOffline(book);
      return;
    }
    content.innerHTML = verses.map(v =>
      '<div data-aya="' + escapeHtml(v.aya) + '" style="margin-bottom:16px;border-bottom:1px solid var(--border-glass);padding-bottom:12px' + (v.aya === aya ? ';background:rgba(212,175,55,0.06);border-radius:8px;padding:12px' : '') + '">' +
        '<strong style="color:var(--accent-gold);font-size:0.85rem">الآية ' + escapeHtml(v.aya) + '</strong>' +
        '<div class="tafseer-verse-text" style="margin-top:6px;font-size:' + state.fontSize + 'px">' + escapeHtml(v.text) + '</div>' +
      '</div>'
    ).join("");
    renderTafseerOffline(book);
  } catch (e) {
    if (content.dataset.request !== requestKey) return;
    content.innerHTML = e.offline
      ? '<p class="tafseer-placeholder">هذا التفسير يُنزَّل عند أول استخدام ويحتاج اتصالاً بالإنترنت.<br>' +
        'يعمل بعدها دون إنترنت. التفسير الميسّر ومعاني القرآن وأسباب النزول متاحة دائماً.</p>' +
        '<p style="text-align:center"><button class="tf-btn tf-retry">إعادة المحاولة</button></p>'
      : '<p class="tafseer-placeholder">تعذر تحميل التفسير</p>';
    const retry = content.querySelector(".tf-retry");
    if (retry) retry.addEventListener("click", () => loadTafseer(book, sura, aya));
    log("Tafseer load error:", e);
  }
}

// شريط «حفظ التفسير للعمل دون إنترنت» أسفل لوحة التفسير (للتفاسير غير المضمّنة)
let tafseerStatusTimer = null;
async function renderTafseerOffline(book) {
  clearTimeout(tafseerStatusTimer);
  const content = $("#tafseerContent");
  if (!content) return;
  let st;
  try {
    const res = await fetch(TAFSEER_API + book + "/status");
    if (!res.ok) return;
    st = await res.json();
  } catch (_) { return; }
  if (currentTafseerBook !== book) return;
  let bar = content.querySelector(".tafseer-offline-bar");
  if (st.bundled || st.saved >= st.total) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "tafseer-offline-bar";
    // خلفية معتمة تماماً وطبقة أعلى: كانت نصوص التفسير تظهر من خلف الشريط
    bar.style.cssText = "position:sticky;bottom:0;z-index:3;margin-top:12px;padding:10px 12px;border-radius:10px;" +
      "background:#0b1124;border:1px solid rgba(212,175,55,0.35);box-shadow:0 -8px 18px rgba(11,17,36,0.95);" +
      "display:flex;gap:10px;align-items:center;justify-content:space-between;font-size:0.85rem";
    content.appendChild(bar);
  }
  if (st.running) {
    bar.innerHTML = '<span>جارٍ حفظ التفسير للعمل دون إنترنت… ' + st.saved + ' / ' + st.total + '</span>';
    tafseerStatusTimer = setTimeout(() => renderTafseerOffline(book), 1500);
    return;
  }
  bar.innerHTML = '<span>محفوظ ' + st.saved + ' من ' + st.total + ' سورة' +
    (st.failed ? ' (تعذّر ' + st.failed + ' — تحقق من الاتصال)' : '') + '</span>' +
    '<button class="tf-btn tf-download" style="background:#d4af37;color:#1a1400;font-weight:700;border-color:#d4af37;white-space:nowrap">حفظ التفسير كاملاً</button>';
  bar.querySelector(".tf-download").addEventListener("click", async () => {
    try { await fetch(TAFSEER_API + book + "/download", { method: "POST" }); } catch (_) {}
    renderTafseerOffline(book);
  });
}

// ─── Settings ───
function openSettings() {
  const panel = $("#settingsPanel");
  if (!panel) return;
  panel.classList.remove("closed");
  panel.classList.add("open");

  $("#riwayaSelect").value = state.riwaya;
  $("#themeSelect").value = state.theme;
  $("#contrastRange").value = state.contrast;
  $("#fontSizeRange").value = state.fontSize;
  $("#flipSoundToggle").checked = state.flipSound;
  $("#keepAwakeToggle").checked = state.keepAwake;
}

function closeSettings() {
  const panel = $("#settingsPanel");
  if (!panel) return;
  panel.classList.remove("open");
  panel.classList.add("closed");
}

function applyTheme(theme) {
  document.body.className = "theme-" + theme;
  state.theme = theme;
  saveState();
}

function applyContrast(val) {
  const parsed = parseFloat(val);
  state.contrast = Number.isFinite(parsed) ? Math.max(0.5, Math.min(1.5, parsed)) : 1;
  document.documentElement.style.setProperty("--page-contrast", String(state.contrast));
  const page = $(".mushaf-page");
  if (page) {
    page.classList.add("contrast-adjusted");
    page.style.setProperty("--page-contrast", String(state.contrast));
  }
  saveState();
}

function changeRiwaya(riwaya) {
  state.riwaya = "hafs";
  const sel = $("#riwayaSelect");
  if (sel) sel.value = "hafs";
  saveState();
  showToast("تتوفر حالياً بيانات المصحف برواية حفص عن عاصم فقط");
}

// ─── Search ───
function openSearch() {
  const panel = $("#searchPanel");
  if (!panel) return;
  panel.classList.remove("closed");
  panel.classList.add("open");
  $("#searchInput").value = "";
  $("#searchInput").focus();
  $("#searchResults").innerHTML = "";
}

function closeSearch() {
  const panel = $("#searchPanel");
  if (!panel) return;
  panel.classList.remove("open");
  panel.classList.add("closed");
}

async function doSearch(query) {
  const results = $("#searchResults");
  if (!results || !query.trim()) return;
  if (!dataReady) {
    results.innerHTML = '<p class="tafseer-placeholder">بيانات المصحف غير محمّلة بعد</p>';
    return;
  }
  results.innerHTML = '<p class="tafseer-placeholder">جاري البحث...</p>';

  try {
    const qRaw = query.trim();
    const qNorm = normalizeArabicSearch(qRaw);
    const matches = [];
    for (let i = 0; i < quranData.length; i++) {
      const v = quranData[i];
      const norm = v._searchNorm || normalizeArabicSearch(v.standard || v.uthmani || "");
      if ((qNorm && norm.includes(qNorm)) || (v.uthmani && v.uthmani.includes(qRaw))) {
        matches.push(v);
        if (matches.length >= 50) break;
      }
    }

    if (!matches.length) {
      results.innerHTML = '<p class="tafseer-placeholder">لا نتائج للبحث</p>';
      return;
    }

    results.innerHTML = matches.map(v => {
      const surahName = (surahData[v.sura_id - 1] || {}).name || ("سورة " + v.sura_id);
      return `<button class="search-result-item" data-sura="${escapeHtml(v.sura_id)}" data-aya="${escapeHtml(v.aya_id)}" data-page="${escapeHtml(v.page_id)}">
        <div class="search-result-surah">${escapeHtml(surahName)} — آية ${escapeHtml(v.aya_id)} (صفحة ${escapeHtml(v.page_id)})</div>
        <div class="search-result-text">${escapeHtml(v.uthmani)}</div>
      </button>`;
    }).join("");

    results.querySelectorAll(".search-result-item").forEach(el => {
      el.addEventListener("click", function () {
        goTo(parseInt(this.dataset.page, 10));
        closeSearch();
        const surahName = (surahData[parseInt(this.dataset.sura) - 1] || {}).name || '';
        showToast("سورة " + surahName + " — الآية " + this.dataset.aya);
      });
    });
  } catch (e) {
    results.innerHTML = '<p class="tafseer-placeholder">تعذر إجراء البحث</p>';
    log("Search error:", e);
  }
}

// ─── Fullscreen ───
function updateMushafFullscreenBtn() {
  const btn = $("#fullscreenBtn");
  const isFull = !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    window.__sakinaElectronFullscreen
  );
  if (btn) {
    btn.classList.toggle("active", isFull);
    btn.title = isFull ? "الخروج من ملء الشاشة (F)" : "ملء الشاشة بدون إطار (F)";
  }
}

document.addEventListener("fullscreenchange", updateMushafFullscreenBtn);
window.addEventListener("sakina-fullscreen-change", updateMushafFullscreenBtn);

function toggleFullscreen() {
  const isNativeFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
  const isElectronFull = !!window.__sakinaElectronFullscreen;
  if (isNativeFull) {
    document.exitFullscreen().catch(() => {
      try { window.open("sakina://toggle-fullscreen", "_blank"); } catch {}
    });
    return;
  }
  if (isElectronFull) {
    try { window.open("sakina://toggle-fullscreen", "_blank"); } catch {}
    return;
  }
  const el = document.documentElement;
  if (el.requestFullscreen) {
    el.requestFullscreen().then(updateMushafFullscreenBtn).catch(() => {
      try { window.open("sakina://toggle-fullscreen", "_blank"); } catch {}
    });
  } else {
    try { window.open("sakina://toggle-fullscreen", "_blank"); } catch {}
  }
}

// ─── Keyboard ───
function initKeyboard() {
  document.addEventListener("keydown", function (e) {
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      if (e.key === "Escape") { e.target.blur(); }
      return;
    }
    if (e.key === "ArrowRight") { e.preventDefault(); prevPage(); playFlipSound(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); nextPage(); playFlipSound(); }
    else if (e.key === "Escape") {
      if ($("#sidebar.open")) closeSidebar();
      else if ($("#recitePanel.open")) closeRecitePanel();
      else if ($("#settingsPanel.open")) closeSettings();
      else if ($("#tafseerPanel.open")) closeTafseer();
      else if ($("#searchPanel.open")) closeSearch();
    }
    else if (e.key === "b" || e.key === "B") toggleBookmark();
    else if (e.key === "f" || e.key === "F") toggleFullscreen();
    else if (e.key === "i" || e.key === "I") { openSidebar(); }
  });
}

// ─── Touch / Swipe ───
function initTouch() {
  const container = $("#pageContainer");
  if (!container) return;
  let sx = 0, sy = 0, swiping = false;

  container.addEventListener("touchstart", function (e) {
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    swiping = false;
  }, { passive: true });

  container.addEventListener("touchmove", function (e) {
    const dx = Math.abs(e.touches[0].clientX - sx);
    const dy = Math.abs(e.touches[0].clientY - sy);
    if (dx > dy && dx > 20) swiping = true;
  }, { passive: true });

  container.addEventListener("touchend", function (e) {
    if (!swiping) return;
    const dx = e.changedTouches[0].clientX - sx;
    if (Math.abs(dx) > 40) {
      // في القراءة العربية من اليمين إلى اليسار: السحب يميناً ينتقل للصفحة التالية (الموجودة يساراً)
      if (dx > 0) { nextPage(); playFlipSound(); }
      else { prevPage(); playFlipSound(); }
    }
    sx = 0; sy = 0; swiping = false;
  }, { passive: true });
}

// ─── Wake Lock ───
let wakeLock = null;
async function requestWakeLock() {
  if (!state.keepAwake || !navigator.wakeLock || document.visibilityState !== "visible") return;
  if (wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch {}
}
function releaseWakeLock() {
  if (wakeLock) {
    try { wakeLock.release(); } catch {}
    wakeLock = null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") requestWakeLock();
  else releaseWakeLock();
});
window.addEventListener("pagehide", releaseWakeLock);
window.addEventListener("beforeunload", releaseWakeLock);

// ─── Flip Sound ───
let flipAudioCtx = null;
function playFlipSound() {
  if (!state.flipSound) return;
  const audioEl = $("#flipAudio");
  if (audioEl) {
    try {
      if (!audioEl.src) audioEl.src = FLIP_SOUND;
      audioEl.volume = 0.35;
      audioEl.currentTime = 0;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => playOscillatorFlip());
      }
      return;
    } catch {}
  }
  playOscillatorFlip();
}

function playOscillatorFlip() {
  if (!flipAudioCtx) {
    try { flipAudioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  }
  if (flipAudioCtx.state === "suspended") flipAudioCtx.resume().catch(() => {});
  try {
    const osc = flipAudioCtx.createOscillator();
    const gain = flipAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(flipAudioCtx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(1800, flipAudioCtx.currentTime);
    gain.gain.setValueAtTime(0.04, flipAudioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, flipAudioCtx.currentTime + 0.08);
    osc.start(flipAudioCtx.currentTime);
    osc.stop(flipAudioCtx.currentTime + 0.1);
  } catch {}
}

// ─── Init Events ───
function initEvents() {
  const prev = $("#prevBtn");
  const next = $("#nextBtn");
  if (prev) prev.addEventListener("click", function () { prevPage(); playFlipSound(); });
  if (next) next.addEventListener("click", function () { nextPage(); playFlipSound(); });

  const prevZone = $("#prevPageZone");
  const nextZone = $("#nextPageZone");
  if (prevZone) prevZone.addEventListener("click", function () { prevPage(); playFlipSound(); });
  if (nextZone) nextZone.addEventListener("click", function () { nextPage(); playFlipSound(); });

  const goBtn = $("#pageGoBtn");
  const pageInput = $("#pageInput");
  if (goBtn && pageInput) {
    goBtn.addEventListener("click", function () {
      const v = parseInt(pageInput.value, 10);
      if (v >= 1 && v <= TOTAL_PAGES) { goTo(v); playFlipSound(); }
    });
    pageInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") goBtn.click();
    });
  }

  $("#bookmarkBtn").addEventListener("click", toggleBookmark);
  $("#indexBtn").addEventListener("click", openSidebar);
  $("#closeSidebar").addEventListener("click", closeSidebar);
  $("#tafseerBtn").addEventListener("click", openTafseer);
  $("#closeTafseer").addEventListener("click", closeTafseer);
  $("#fullscreenBtn").addEventListener("click", toggleFullscreen);
  $("#settingsToggleBtn").addEventListener("click", openSettings);
  $("#closeSettings").addEventListener("click", closeSettings);
  $("#searchToggleBtn").addEventListener("click", openSearch);
  $("#closeSearch").addEventListener("click", closeSearch);

  // Sidebar tabs
  $$(".st-btn").forEach(b => {
    b.addEventListener("click", function () {
      $$(".st-btn").forEach(x => x.classList.remove("active"));
      this.classList.add("active");
      $$(".st-content").forEach(c => c.classList.remove("active"));
      const target = $("#st" + this.dataset.tab.charAt(0).toUpperCase() + this.dataset.tab.slice(1));
      if (target) target.classList.add("active");
    });
  });

  // Sidebar search
  const ss = $("#sidebarSearch");
  if (ss) {
    let st;
    ss.addEventListener("input", function () {
      clearTimeout(st);
      st = setTimeout(() => renderSurahs(this.value), 300);
    });
  }

  // Tafseer tabs
  $$(".tf-btn").forEach(b => {
    b.addEventListener("click", function () {
      $$(".tf-btn").forEach(x => x.classList.remove("active"));
      this.classList.add("active");
      currentTafseerBook = this.dataset.book;
      const surah = getSurahByPage(state.page);
      if (surah) loadTafseer(currentTafseerBook, surah.number, 1);
    });
  });

  // Settings controls
  $("#riwayaSelect").addEventListener("change", function () { changeRiwaya(this.value); });
  $("#themeSelect").addEventListener("change", function () { applyTheme(this.value); });
  $("#contrastRange").addEventListener("input", function () { applyContrast(this.value); });
  $("#fontSizeRange").addEventListener("input", function () {
    state.fontSize = parseInt(this.value, 10) || 16;
    document.querySelectorAll("#tafseerContent .tafseer-verse-text").forEach((el) => {
      el.style.fontSize = state.fontSize + "px";
    });
    saveState();
  });
  $("#flipSoundToggle").addEventListener("change", function () { state.flipSound = this.checked; saveState(); });
  $("#keepAwakeToggle").addEventListener("change", function () {
    state.keepAwake = this.checked;
    saveState();
    if (state.keepAwake) requestWakeLock();
    else releaseWakeLock();
  });

  // Search
  $("#searchBtn").addEventListener("click", function () {
    doSearch($("#searchInput").value);
  });
  $("#searchInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter") doSearch(this.value);
  });
}

// ══════════════════════════════════════════════════════════════
//  RECITATION MODE — fullscreen synchronized verse + audio
// ══════════════════════════════════════════════════════════════

const RECITE_RECITERS = [
  { name: "محمد الفقيه", cdnUrl: "https://cdn.mp3quran.net/audio/muhammad-faqih/r1/", mp3quran: "muhammad-faqih" },
  { name: "مشاري العفاسي", timingId: 123, cdnUrl: "https://cdn.mp3quran.net/audio/mishary-alafasy/r1/", mp3quran: "afs", server: 8, github: 1, cdnEdition: "ar.alafasy" },
  { name: "أبو بكر الشاطري", timingId: 4, cdnUrl: "https://cdn.mp3quran.net/audio/abubakr-shatri/r1/", mp3quran: "shatri", server: 11, github: 2, cdnEdition: "ar.abubakrshatri" },
  { name: "ناصر القطامي", timingId: 86, cdnUrl: "https://cdn.mp3quran.net/audio/nasser-qatami/r1/", mp3quran: "qtm", server: 6, github: 3, cdnEdition: "ar.nasserqatami" },
  { name: "ياسر الدوسري", timingId: 92, cdnUrl: "https://cdn.mp3quran.net/audio/yasser-dosari/r1/", mp3quran: "yasser", server: 11, github: 4 },
  { name: "هاني الرفاعي", timingId: 89, cdnUrl: "https://cdn.mp3quran.net/audio/hani-rifai/r1/", mp3quran: "hani", server: 8, github: 5, cdnEdition: "ar.hanirifai" },
  { name: "عبدالباسط عبدالصمد مرتل", timingId: 51, cdnUrl: "https://cdn.mp3quran.net/audio/abdulbasit-abdulsamad/r1/", mp3quran: "basit", server: 7, cdnEdition: "ar.abdulbasitmurattal" },
  { name: "عبدالباسط عبدالصمد مجود", timingId: 53, cdnUrl: "https://cdn.mp3quran.net/audio/abdulbasit-abdulsamad/r3/", mp3quran: "basit_mjwd", server: 13 },
  { name: "محمد صديق المنشاوي مرتل", timingId: 112, cdnUrl: "https://cdn.mp3quran.net/audio/muhammad-minshawi/r1/", mp3quran: "minsh", server: 10, cdnEdition: "ar.minshawi" },
  { name: "محمود خليل الحصري مرتل", timingId: 118, cdnUrl: "https://cdn.mp3quran.net/audio/mahmoud-husary/r1/", mp3quran: "husr", server: 13, cdnEdition: "ar.husary" },
  { name: "محمود خليل الحصري مجود", timingId: 120, cdnUrl: "https://cdn.mp3quran.net/audio/mahmoud-husary/r3/", mp3quran: "husr_mjwd", server: 13 },
  { name: "محمد الطبلاوي", timingId: 106, cdnUrl: "https://cdn.mp3quran.net/audio/muhammad-tablawi/r1/", mp3quran: "tblawi", server: 12 },
  { name: "مصطفى إسماعيل", timingId: 288, cdnUrl: "https://cdn.mp3quran.net/audio/mustafa-ismail/r2/", mp3quran: "mustafa", server: 8 },
  { name: "ماهر المعيقلي", timingId: 133, cdnUrl: "https://cdn.mp3quran.net/audio/maher-muaiqly/r3/", mp3quran: "maher", server: 12, cdnEdition: "ar.mahermuaiqly" },
  { name: "سعد الغامدي", timingId: 30, cdnUrl: "https://cdn.mp3quran.net/audio/saad-ghamdi/r1/", mp3quran: "s_gmd", server: 7 },
  { name: "عبدالرحمن السديس", timingId: 54, cdnUrl: "https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/", mp3quran: "sds", server: 11, cdnEdition: "ar.abdurrahmaansudais" },
  { name: "سعود الشريم", timingId: 31, cdnUrl: "https://cdn.mp3quran.net/audio/saud-shuraim/r1/", mp3quran: "shur", server: 7, cdnEdition: "ar.saudalshuraim" },
  { name: "بندر بليلة", timingId: 217, cdnUrl: "https://cdn.mp3quran.net/audio/bandar-baleela/r1/", mp3quran: "balilah", server: 6 },
  { name: "محمد جبريل", mp3quran: "jbrl", server: 8, cdnEdition: "ar.muhammadjibreel" },
  { name: "خالد القحطاني", timingId: 21, cdnUrl: "https://cdn.mp3quran.net/audio/khalid-qahtani/r1/", mp3quran: "qht", server: 10 },
  { name: "خالد الجليل", timingId: 20, cdnUrl: "https://cdn.mp3quran.net/audio/khalid-jalil/r1/", mp3quran: "jleel", server: 10 },
  { name: "علي الحذيفي", timingId: 74, cdnUrl: "https://cdn.mp3quran.net/audio/ali-hudhaifi/r1/", mp3quran: "hthfi", server: 9 },
  { name: "عبدالله الجهني", timingId: 62, cdnUrl: "https://cdn.mp3quran.net/audio/abdullah-juhani/r1/", mp3quran: "jhn", server: 13 },
  { name: "إدريس أبكر", timingId: 12, cdnUrl: "https://cdn.mp3quran.net/audio/idrees-abkar/r1/", mp3quran: "abkr", server: 6 },
  { name: "أحمد بن علي العجمي", timingId: 5, cdnUrl: "https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/", mp3quran: "ajm", server: 10, cdnEdition: "ar.ahmadajamy" },
  { name: "صلاح البدير", timingId: 43, cdnUrl: "https://cdn.mp3quran.net/audio/salah-budair/r1/", mp3quran: "s_bud", server: 6 },
  { name: "هيثم الدخين", timingId: 273, cdnUrl: "https://cdn.mp3quran.net/audio/haitham-dukhain/r1/", mp3quran: "h_dukhain", server: 16, extra: "Rewayat-Hafs-A-n-Assem" },
  { name: "أكرم العلاقمي", timingId: 10, cdnUrl: "https://cdn.mp3quran.net/audio/akram-alaqmi/r1/", mp3quran: "akrm", server: 9 },
  { name: "محمد أيوب", timingId: 109, cdnUrl: "https://cdn.mp3quran.net/audio/muhammad-ayyub/r1/", mp3quran: "ayyub", server: 8, cdnEdition: "ar.muhammadayyoub" },
  { name: "محمود علي البنا", timingId: 122, cdnUrl: "https://cdn.mp3quran.net/audio/mahmoud-banna/r2/", mp3quran: "bna", server: 8, cdnEdition: "ar.mahmoudalibannah" },
  { name: "محمد المحيسني", mp3quran: "mhsny", server: 11 },
  { name: "إبراهيم الأخضر", timingId: 1, cdnUrl: "https://cdn.mp3quran.net/audio/ibrahim-akhdar/r1/", mp3quran: "akdr", server: 6, cdnEdition: "ar.ibrahimakhbar" },
  { name: "عبد الله بصفر", timingId: 60, cdnUrl: "https://cdn.mp3quran.net/audio/abdullah-basfar/r1/", mp3quran: "bsfr", server: 6, cdnEdition: "ar.abdullahbasfar" },
  { name: "عبد الله خياط", timingId: 61, cdnUrl: "https://cdn.mp3quran.net/audio/abdullah-khayyat/r1/", mp3quran: "kyat", server: 12 },
  { name: "خليفة الطنيجي", timingId: 24, cdnUrl: "https://cdn.mp3quran.net/audio/khalifa-tunaiji/r1/", mp3quran: "tnjy", server: 12 },
  { name: "علي جابر", timingId: 76, cdnUrl: "https://cdn.mp3quran.net/audio/ali-jaber/r1/", mp3quran: "a_jbr", server: 11 },
  { name: "عبد الله الكندري", mp3quran: "Abdullahk", server: 10 },
  { name: "عبد الرحمن الماجد", timingId: 236, cdnUrl: "https://cdn.mp3quran.net/audio/abdulrahman-majed/r1/", mp3quran: "a_majed", server: 10 },
  { name: "أحمد الحواشي", timingId: 6, cdnUrl: "https://cdn.mp3quran.net/audio/ahmad-hawashi/r1/", mp3quran: "hawashi", server: 11 },
  { name: "أحمد نعينع", timingId: 9, cdnUrl: "https://cdn.mp3quran.net/audio/ahmad-naina/r1/", mp3quran: "ahmad_nu", server: 11 },
  { name: "صالح الهبدان", timingId: 42, cdnUrl: "https://cdn.mp3quran.net/audio/saleh-habdan/r1/", mp3quran: "habdan", server: 6 },
  { name: "عبد الله الموسى", timingId: 243, cdnUrl: "https://cdn.mp3quran.net/audio/abdullah-mousa/r1/", mp3quran: "mousa", server: 14, extra: "Rewayat-Hafs-A-n-Assem" },
  { name: "خالد المهنا", timingId: 159, cdnUrl: "https://cdn.mp3quran.net/audio/khalid-mohanna/r1/", mp3quran: "mohna", server: 11 },
  { name: "عادل ريان", timingId: 48, cdnUrl: "https://cdn.mp3quran.net/audio/adel-rayyan/r1/", mp3quran: "ryan", server: 8 },
  { name: "نبيل الرفاعي", timingId: 87, cdnUrl: "https://cdn.mp3quran.net/audio/nabil-rifai/r1/", mp3quran: "nabil", server: 9 },
  { name: "بدر التركي", mp3quran: "bader", server: 10, extra: "Rewayat-Hafs-A-n-Assem" },
  { name: "محمد عبد الكريم", timingId: 115, cdnUrl: "https://cdn.mp3quran.net/audio/muhammad-abdulkareem/r1/", mp3quran: "m_krm", server: 12 },
  { name: "ناصر الماجد", mp3quran: "nasser_almajed", server: 14 },
  { name: "عبد المحسن العبيكان", timingId: 69, cdnUrl: "https://cdn.mp3quran.net/audio/abdulmohsen-obaikan/r1/", mp3quran: "obk", server: 12 },
  { name: "عبد الباري الثبيتي", timingId: 49, cdnUrl: "https://cdn.mp3quran.net/audio/abdulbari-thubaiti/r1/", mp3quran: "thubti", server: 6, cdnEdition: "ar.abdulbariaththubaity" },
  { name: "ياسر القرشي", mp3quran: "qurashi", server: 9 },
  { name: "عبد العزيز الزهراني", timingId: 56, cdnUrl: "https://cdn.mp3quran.net/audio/abdulaziz-zahrani/r1/", mp3quran: "zahrani", server: 9 },
  { name: "محمد اللحيدان", mp3quran: "lhdan", server: 8 },
  { name: "عبد المحسن القاسم", timingId: 67, cdnUrl: "https://cdn.mp3quran.net/audio/abdulmohsen-qasim/r1/", mp3quran: "qasm", server: 8, cdnEdition: "ar.abdulmuhsinalqasim" },
  { name: "عبد العزيز الأحمد", timingId: 55, cdnUrl: "https://cdn.mp3quran.net/audio/abdulaziz-ahmad/r1/", mp3quran: "a_ahmed", server: 11 },
  { name: "سهل ياسين", timingId: 32, cdnUrl: "https://cdn.mp3quran.net/audio/sahl-yassin/r1/", mp3quran: "shl", server: 6 },
  { name: "زكي داغستاني", timingId: 33, cdnUrl: "https://cdn.mp3quran.net/audio/zaki-daghistani/r1/", mp3quran: "zaki", server: 9 },
  { name: "ماجد الزامل", timingId: 139, cdnUrl: "https://cdn.mp3quran.net/audio/majed-zamil/r1/", mp3quran: "zaml", server: 9 },
  { name: "داود حمزة", timingId: 25, cdnUrl: "https://cdn.mp3quran.net/audio/dawood-hamza/r1/", mp3quran: "hamza", server: 9 },
  { name: "صالح آل طالب", mp3quran: "tlb", server: 9 },
  { name: "عبد الودود حنيف", timingId: 71, cdnUrl: "https://cdn.mp3quran.net/audio/abdulwadood-haneef/r1/", mp3quran: "wdod", server: 8 },
  { name: "أحمد صابر", timingId: 8, cdnUrl: "https://cdn.mp3quran.net/audio/ahmad-saber/r1/", mp3quran: "saber", server: 8 },
  { name: "أحمد الحذيفي", mp3quran: "ahmad_huth", server: 8 },
  { name: "ناصر العصفور", mp3quran: "alosfor", server: 14 },
  { name: "خالد عبد الكافي", timingId: 22, cdnUrl: "https://cdn.mp3quran.net/audio/khalid-abdulkafi/r1/", mp3quran: "kafi", server: 11 },
  { name: "عادل الكلباني", mp3quran: "a_klb", server: 8 },
  { name: "فارس عباد", timingId: 81, cdnUrl: "https://cdn.mp3quran.net/audio/fares-abbad/r1/", mp3quran: "frs_a", server: 8, cdnEdition: "ar.faresabbad" },
  { name: "إبراهيم الجرمي", mp3quran: "jormy", server: 11 },
  { name: "إبراهيم الدوسري", timingId: 232, cdnUrl: "https://cdn.mp3quran.net/audio/ibrahim-dosari/r2/", mp3quran: "ibrahim_dosri", server: 10, extra: "Rewayat-Hafs-A-n-Assem" },
  { name: "أحمد عامر", timingId: 203, cdnUrl: "https://cdn.mp3quran.net/audio/ahmad-amer/r1/", mp3quran: "Aamer", server: 10 },
  { name: "عبدالرحمن العوسي", timingId: 225, cdnUrl: "https://cdn.mp3quran.net/audio/abdulrahman-oosi/r1/", mp3quran: "aloosi", server: 6 },
];

const GITHUB_BASE = "https://github.com/The-Quran-Project/Quran-Audio-Chapters/raw/refs/heads/main/Data";
const SERVER = window.location.origin;

let rec = {
  panel: null,
  verses: [],
  surahNum: 1,
  recIdx: 0,
  playing: false,
  audio: null,
  verseIdx: -1,
  _timings: [],
  _endTimings: [],
  _rawApiTimings: null,
  _hasExactReciterTiming: false,
  _timingExactMatched: false,
  _syncDur: 0,
  _lastAdv: -1,
  _timeOff: 0,
  repeatSurah: false,
};
try { rec.repeatSurah = localStorage.getItem("sakina_repeat_surah") === "1"; } catch (_) {}

function reciteAudioUrls(surahNum) {
  var r = RECITE_RECITERS[rec.recIdx] || RECITE_RECITERS[0];
  var pad3 = String(surahNum).padStart(3, "0");
  var urls = [];
  function addUrl(u) {
    if (!u) return;
    var proxied = SERVER + "/proxy?url=" + encodeURIComponent(u);
    if (urls.indexOf(proxied) === -1) urls.push(proxied);
    if (urls.indexOf(u) === -1) urls.push(u);
  }
  // الأولوية 1: رابط CDN الرسمي المتطابق 100% مع توقيتات الآيات (ayat_timing)
  if (r.cdnUrl) {
    addUrl(r.cdnUrl + pad3 + ".mp3");
  }
  // الأولوية 2: خوادم mp3quran الرسمية للسورة الكاملة
  if (r.mp3quran && r.server) {
    var mpUrl = "https://server" + r.server + ".mp3quran.net/" + r.mp3quran + "/" + (r.extra ? r.extra + "/" : "") + pad3 + ".mp3";
    addUrl(mpUrl);
  }
  // الأولوية 3: مستودع السور الكاملة أو شبكة Islamic Network CDN للسورة الكاملة فقط
  if (r.github) {
    addUrl(GITHUB_BASE + "/" + r.github + "/" + surahNum + ".mp3");
  }
  if (r.cdnEdition) {
    addUrl("https://cdn.islamic.network/quran/audio-surah/128/" + r.cdnEdition + "/" + surahNum + ".mp3");
  }
  return urls;
}

// نموذج صوتي تجويدي دقيق لحساب الوزن الصوتي الحقيقي لكل آية (حروف النطق + حروف المد + الغنة والشدة + الوقف)
function computeVersePhoneticWeight(text) {
  var raw = String(text || "");
  if (!raw) return 1;
  // حروف المد الطويل والألف الخنجرية وعلامة المد (تُمدّ من حركتين إلى 6 حركات في التلاوة)
  var maddMatches = raw.match(/[آاويى\u0670\u0653\u06E5\u06E6]/g);
  var maddCount = maddMatches ? maddMatches.length : 0;
  // علامات الشدة والغنة (نّ / مّ) التي تضيف زمن غنة بمقدار حركتين
  var ghunnahMatches = raw.match(/[نم]\u0651/g);
  var ghunnahCount = ghunnahMatches ? ghunnahMatches.length : 0;
  var shaddaMatches = raw.match(/\u0651/g);
  var shaddaCount = shaddaMatches ? shaddaMatches.length : 0;
  // الحروف العربية المنطوقة الفعلية بعد استبعاد التشكيل والرموز العثمانية
  var spokenLetters = raw.replace(/[^\u0621-\u063A\u0641-\u064A]/g, "").length;
  var wordCount = raw.trim().split(/\s+/).filter(Boolean).length;
  // معادلة الوزن الصوتي التجويدي
  return Math.max(2, spokenLetters * 1.0 + maddCount * 1.55 + ghunnahCount * 1.8 + shaddaCount * 0.65 + wordCount * 0.45);
}

var _ayatTimingMemCache = {};

function fetchExactVerseTimings(surahNum, reciter) {
  var r = reciter || RECITE_RECITERS[rec.recIdx] || RECITE_RECITERS[0];
  var readId = r.timingId || 123; // استخدام توقيت القارئ نفسه إن وُجد، أو توقيت مرجعي معياري للنسب الزمنية
  var hasExact = !!r.timingId;
  var cacheKey = readId + ":" + surahNum;
  if (_ayatTimingMemCache[cacheKey]) {
    return Promise.resolve({ data: _ayatTimingMemCache[cacheKey], exact: hasExact });
  }
  var localApi = SERVER + "/api/ayat-timing?surah=" + surahNum + "&read=" + readId;
  var remoteApi = "https://www.mp3quran.net/api/v3/ayat_timing?surah=" + surahNum + "&read=" + readId;
  return fetch(localApi)
    .then(function(res) {
      if (!res.ok) throw new Error("Local timing HTTP " + res.status);
      return res.json();
    })
    .catch(function() {
      return fetch(remoteApi).then(function(res2) {
        if (!res2.ok) throw new Error("Remote timing HTTP " + res2.status);
        return res2.json();
      });
    })
    .then(function(data) {
      if (Array.isArray(data) && data.length > 0) {
        _ayatTimingMemCache[cacheKey] = data;
        return { data: data, exact: hasExact };
      }
      return { data: null, exact: false };
    })
    .catch(function() {
      return { data: null, exact: false };
    });
}

function loadSurahVerses(surahNum) {
  const found = surahData.find(s => s.number === surahNum);
  if (!found) return Promise.resolve({ verses: [], surah: null });
  const verses = quranData.filter(v => v.sura_id === surahNum);
  const rawWeights = verses.map(v => computeVersePhoneticWeight(v.uthmani || v.standard || ""));
  const totalWeight = rawWeights.reduce((s, w) => s + w, 0);
  const timings = verses.map((v, idx) => ({
    aya: v.aya_id,
    page: v.page_id,
    text: v.uthmani || v.standard || "",
    phoneticWeight: rawWeights[idx],
    weight: rawWeights[idx] / Math.max(totalWeight, 1),
  }));
  const currentReciter = RECITE_RECITERS[rec.recIdx] || RECITE_RECITERS[0];
  return fetchExactVerseTimings(surahNum, currentReciter).then(function(timingRes) {
    rec._rawApiTimings = timingRes.data;
    rec._hasExactReciterTiming = timingRes.exact;
    return { verses: timings, surah: found };
  });
}

function populateReciters() {
  const sel = $("#reciteReciter");
  if (!sel) return;
  sel.innerHTML = "";
  RECITE_RECITERS.forEach((r, i) => {
    const o = document.createElement("option");
    o.value = i; o.textContent = r.name;
    sel.appendChild(o);
  });
}

function populateSurahs() {
  var sel = $("#reciteSurahSelect");
  if (!sel || !surahData.length) return;
  sel.innerHTML = "";
  surahData.forEach(function(s) {
    var o = document.createElement("option");
    o.value = s.number;
    o.textContent = s.number + ". " + s.name;
    sel.appendChild(o);
  });
}

function reciteGoToSurah(num, autoStart) {
  if (num < 1 || num > 114) return;
  rec.surahNum = num;
  stopRecitation();
  var ss = $("#reciteSurahSelect");
  if (ss) ss.value = String(num);
  var rn = $("#reciteReciterName");
  if (rn && RECITE_RECITERS[rec.recIdx]) rn.textContent = RECITE_RECITERS[rec.recIdx].name;
  var targetSurah = getSurahByNumber(num);
  if (targetSurah && targetSurah.startingPage && targetSurah.startingPage !== state.page) {
    goTo(targetSurah.startingPage);
    updateRecitePageLabel();
  }
  loadSurahVerses(num).then(function(r) {
    rec.verses = r.verses;
    renderVerses(r.verses);
    var sn = $("#reciteSurahName");
    if (sn && r.surah) sn.textContent = "سورة " + r.surah.name + " [" + r.surah.number + "/114]";
    if (autoStart) startRecitation();
  });
}

function openRecitePanel() {
  rec.panel = $("#recitePanel");
  if (!rec.panel) return;

  document.body.classList.add("reciting");

  var surah = getSurahByPage(state.page);
  rec.surahNum = surah ? surah.number : 1;
  rec.verseIdx = -1;

  populateSurahs();
  populateReciters();
  var rs = $("#reciteReciter");
  if (rs) rs.value = rec.recIdx;
  var ss = $("#reciteSurahSelect");
  if (ss) ss.value = rec.surahNum;
  var rn = $("#reciteReciterName");
  if (rn && RECITE_RECITERS[rec.recIdx]) rn.textContent = RECITE_RECITERS[rec.recIdx].name;

  // مزامنة حالة خيار تكرار السورة مع الإعداد المحفوظ
  try { rec.repeatSurah = localStorage.getItem("sakina_repeat_surah") === "1"; } catch (_) {}
  var repChk = $("#reciteRepeatSurah");
  var repWrap = $("#reciteRepeatWrap");
  if (repChk) repChk.checked = rec.repeatSurah;
  if (repWrap) repWrap.classList.toggle("active", rec.repeatSurah);

  closeSidebar(); closeSettings(); closeTafseer(); closeSearch();
  rec.panel.classList.remove("closed"); rec.panel.classList.add("open");
  updateRecitePageLabel();

  loadSurahVerses(rec.surahNum).then(function(r) {
    rec.verses = r.verses;
    renderVerses(r.verses);
    var sn = $("#reciteSurahName");
    if (sn && r.surah) sn.textContent = "سورة " + r.surah.name + " [" + r.surah.number + "/114]";
  });
}

function closeRecitePanel() {
  stopRecitation();
  if (rec.panel) { rec.panel.classList.remove("open"); rec.panel.classList.add("closed"); }
  document.body.classList.remove("reciting");
}

function renderVerses(verses) {
  var c = $("#reciteVerses");
  if (!c) return;
  c.innerHTML = verses.map(function(v, i) {
    return '<div class="recite-verse" data-idx="' + i + '" title="اضغط للانتقال إلى الآية ' + v.aya + '">' +
      '<span class="verse-num">' + v.aya + '</span>' + v.text +
    '</div>';
  }).join("");
  c.querySelectorAll(".recite-verse").forEach(function(el) {
    el.addEventListener("click", function () {
      var idx = parseInt(this.dataset.idx, 10);
      if (rec.audio) {
        jumpToVerse(idx);
        if (!rec.playing) toggleRecitation();
      } else {
        startRecitation(idx);
      }
    });
  });
  highlightVerse(0);
}

var reciteTick = null;

function setReciteStatus(msg) {
  var s = $("#reciteStatus");
  if (s) s.textContent = msg || "";
}

function formatSec(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  var m = Math.floor(sec / 60);
  var s = Math.floor(sec % 60);
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

function reciteSync() {
  if (!rec.playing || !rec.audio) return;
  var a = rec.audio;
  var t = a.currentTime;
  if (!isFinite(t) || t < 0) t = 0;
  var dur = rec._syncDur;
  if (!isFinite(dur) || dur <= 0) {
    dur = a.duration;
    if (isFinite(dur) && dur > 0) {
      rec._syncDur = dur;
      buildReciteTimings();
    } else {
      return;
    }
  }

  var idx = -1;
  if (rec._timings && rec._timings.length) {
    idx = getVerseAtTime(t);
  }
  if (idx < 0) {
    idx = getLinearVerse(t, dur);
  }

  if (idx !== rec.verseIdx) {
    rec.verseIdx = idx;
    rec._lastAdv = t;
    highlightVerse(idx);
    updateVerseIndicator();
  }

  var pb = $("#reciteProgressBar");
  if (pb) pb.style.width = Math.min(100, (t / dur) * 100) + "%";

  window._rc = (window._rc || 0) + 1;
  if (window._rc % 6 === 0) {
    var syncBadge = rec._timingExactMatched ? "مزامنة دقيقة ✓" : "مزامنة ذكية ✓";
    var offMsg = rec._timeOff ? (" · إزاحة " + (rec._timeOff > 0 ? "+" : "") + (-rec._timeOff).toFixed(1) + "ث") : "";
    var repMsg = rec.repeatSurah ? " · 🔁 تكرار مفعّل" : "";
    setReciteStatus(
      "الآية " + (idx + 1) + " من " + rec.verses.length +
      "  |  " + formatSec(t) + " / " + formatSec(dur) +
      "  |  " + syncBadge + offMsg + repMsg
    );
  }
}

function getLinearVerse(t, dur) {
  var ratio = t / Math.max(dur, 1);
  var v = ratio >= 1 ? rec.verses.length - 1 : Math.floor(ratio * rec.verses.length);
  return Math.max(0, Math.min(rec.verses.length - 1, v));
}

function getVerseAtTime(t) {
  var adjusted = t + (rec._timeOff || 0);
  // البحث الثنائي السريع في جدول بداية الآيات
  var arr = rec._timings;
  var lo = 0, hi = arr.length - 1, ans = 0;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    if (adjusted >= arr[mid]) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function buildReciteTimings() {
  var a = rec.audio;
  if (!a || !rec.verses.length) return;
  var dur = a.duration;
  if (isFinite(dur) && dur > 0 && dur < 18000) {
    rec._syncDur = dur;
    buildWeightTimings(dur);
  } else {
    var fallbackDur = rec.verses.length * 8;
    rec._syncDur = fallbackDur;
    buildWeightTimings(fallbackDur);
  }
  rec.verseIdx = -1;
  rec._lastAdv = -1;
  reciteSync();
}

function buildWeightTimings(dur) {
  var n = rec.verses.length;
  if (!n) return;

  // محاولة استخدام التوقيتات الزمنية الحقيقية (بالملي ثانية) من واجهة ayat_timing
  var raw = rec._rawApiTimings;
  if (Array.isArray(raw) && raw.length > 0) {
    var byAyah = {};
    var maxEndMs = 0;
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i];
      var aNum = Number(item.ayah);
      var stMs = Number(item.start_time);
      var enMs = Number(item.end_time);
      if (aNum >= 1 && isFinite(stMs) && isFinite(enMs) && enMs >= stMs) {
        byAyah[aNum] = { start: stMs / 1000, end: enMs / 1000 };
        if (enMs > maxEndMs) maxEndMs = enMs;
      }
    }
    var apiTotalSec = maxEndMs / 1000;
    var matchedCount = 0;
    for (var k = 0; k < n; k++) {
      if (byAyah[rec.verses[k].aya]) matchedCount++;
    }

    if (matchedCount >= Math.max(1, Math.floor(n * 0.9)) && apiTotalSec > 1) {
      var scale = dur / apiTotalSec;
      // إذا كان القارئ يملك توقيتاً رسمياً خاصاً به والملف الصوتي متطابق معه:
      if (rec._hasExactReciterTiming && scale >= 0.92 && scale <= 1.08) {
        rec._timings = [];
        rec._endTimings = [];
        var prevEnd = 0;
        for (var j = 0; j < n; j++) {
          var ayaId = rec.verses[j].aya;
          var entry = byAyah[ayaId];
          var sTime = entry ? entry.start * scale : prevEnd;
          var eTime = entry ? entry.end * scale : sTime + (dur / n);
          if (j === 0) sTime = Math.min(sTime, entry ? entry.start : 0);
          rec._timings.push(sTime);
          rec._endTimings.push(eTime);
          prevEnd = eTime;
        }
        rec._timingExactMatched = true;
        return;
      }

      // إذا كان القارئ يستخدم ملفاً صوتياً بمدة مختلفة (مثل الشيخ محمد الفقيه أو خادم بديل):
      // ندمج التوزيع الزمني المرجعي الحقيقي للآيات (75%) مع الوزن الصوتي التجويدي (25%) مع مراعاة الاستعاذة والبسملة
      var firstEntry = byAyah[1];
      var refIntroRatio = firstEntry ? Math.min(0.18, Math.max(0, firstEntry.start / apiTotalSec)) : 0;
      var introSec = Math.min(rec.surahNum === 9 ? 4.5 : 6.2, dur * refIntroRatio);
      var bodyDur = Math.max(1, dur - introSec);

      var combinedWeights = [];
      var sumCombined = 0;
      for (var m = 0; m < n; m++) {
        var vObj = rec.verses[m];
        var eObj = byAyah[vObj.aya];
        var apiVerseDur = eObj ? Math.max(0.4, eObj.end - eObj.start) : (apiTotalSec / n);
        var apiRatio = apiVerseDur / Math.max(1, apiTotalSec - (firstEntry ? firstEntry.start : 0));
        var phonRatio = vObj.weight;
        var cw = apiRatio * 0.75 + phonRatio * 0.25;
        combinedWeights.push(cw);
        sumCombined += cw;
      }

      rec._timings = [];
      rec._endTimings = [];
      var cursor = introSec;
      for (var p = 0; p < n; p++) {
        var vDur = (combinedWeights[p] / Math.max(sumCombined, 0.0001)) * bodyDur;
        // الآية الأولى تبدأ تظليلها من بداية الملف أو بعد الاستعاذة مباشرة
        rec._timings.push(p === 0 ? Math.max(0, introSec * 0.65) : cursor);
        cursor += vDur;
        rec._endTimings.push(cursor);
      }
      rec._timingExactMatched = false;
      return;
    }
  }

  // النموذج الصوتي التجويدي الاحتياطي (عند عدم توفر الاتصال بالإنترنت)
  var defaultIntro = rec.surahNum === 1 ? Math.min(4.8, dur * 0.11) : (rec.surahNum === 9 ? Math.min(4.0, dur * 0.06) : Math.min(5.8, dur * 0.09));
  var pausePerVerse = Math.min(1.15, (dur * 0.14) / n);
  var totalWeight = rec.verses.reduce(function(s, v) { return s + v.weight; }, 0);
  var remaining = Math.max(0.5, dur - defaultIntro - n * pausePerVerse);
  var speed = remaining / Math.max(totalWeight, 0.01);
  var c = defaultIntro;
  rec._timings = [];
  rec._endTimings = [];
  for (var idx = 0; idx < n; idx++) {
    var startT = idx === 0 ? Math.max(0, defaultIntro * 0.65) : c;
    rec._timings.push(startT);
    c += pausePerVerse + rec.verses[idx].weight * speed;
    rec._endTimings.push(c);
  }
  rec._timingExactMatched = false;
}

function stopReciteTick() {
  if (reciteTick) { clearInterval(reciteTick); reciteTick = null; }
}

function startReciteTick() {
  stopReciteTick();
  reciteTick = setInterval(reciteSync, 60);
}

function startRecitation(initialVerseIdx) {
  stopRecitation();
  var currentReciter = RECITE_RECITERS[rec.recIdx] || RECITE_RECITERS[0];
  var urls = reciteAudioUrls(rec.surahNum);
  if (!urls.length) { showToast("مصدر الصوت غير متاح"); return; }

  var btn = $("#recitePlayBtn");
  function setBtn(playing) {
    if (!btn) return;
    if (playing) { btn.classList.add("playing"); btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'; }
    else { btn.classList.remove("playing"); btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>'; }
  }

  // التأكد من جلب توقيتات الآيات الدقيقة لهذا القارئ وهذه السورة
  var timingPromise = fetchExactVerseTimings(rec.surahNum, currentReciter).then(function(timingRes) {
    rec._rawApiTimings = timingRes.data;
    rec._hasExactReciterTiming = timingRes.exact;
    if (rec.audio && isFinite(rec.audio.duration) && rec.audio.duration > 0) {
      buildReciteTimings();
    }
  });

  var srcIdx = 0;
  function tryNext() {
    if (srcIdx >= urls.length) { setBtn(false); setReciteStatus("✕ تعذر تحميل التلاوة"); showToast("تعذر تحميل التلاوة"); return; }
    var a = new Audio();
    var currentUrl = urls[srcIdx++];
    if (currentUrl.startsWith(SERVER) || currentUrl.startsWith("/")) {
      a.crossOrigin = "anonymous";
    }
    setReciteStatus("جارٍ تحميل التلاوة ومزامنة الآيات… [" + srcIdx + "/" + urls.length + "]");
    a.addEventListener("error", function() {
      if (rec.audio === a) { rec.audio = null; rec.playing = false; stopReciteTick(); }
      a.remove();
      tryNext();
    }, { once: true });
    a.addEventListener("loadedmetadata", function() {
      rec.audio = a;
      rec.playing = true;
      setBtn(true);
      timingPromise.finally(function() {
        if (rec.audio !== a) return;
        buildReciteTimings();
        if (typeof initialVerseIdx === "number" && initialVerseIdx > 0) {
          jumpToVerse(initialVerseIdx);
        }
      });
      a.play().catch(function() {
        if (rec.audio === a) { rec.audio = null; rec.playing = false; }
        stopReciteTick();
        tryNext();
      });
      updateVerseIndicator();
      startReciteTick();
    });
    a.addEventListener("durationchange", function() {
      if (rec.audio === a && isFinite(a.duration) && a.duration > 0) {
        buildReciteTimings();
      }
    });
    a.addEventListener("ended", function() {
      if (rec.audio !== a) return;
      if (rec.repeatSurah) {
        // إعادة قراءة السورة نفسها عند تفعيل خيار التكرار
        rec.verseIdx = -1;
        a.currentTime = 0;
        a.play().then(function() {
          setBtn(true);
          rec.playing = true;
          startReciteTick();
          showToast("🔁 إعادة قراءة السورة");
        }).catch(function() {
          startRecitation();
        });
      } else {
        rec.playing = false;
        setBtn(false);
        stopReciteTick();
        setReciteStatus("انتهت التلاوة ✓");
      }
    });
    a.src = currentUrl;
    a.load();
  }
  tryNext();
}

function prevVerse() {
  if (!rec.verses.length) return;
  var target = Math.max(0, (rec.verseIdx > 0 ? rec.verseIdx - 1 : 0));
  if (rec.audio) {
    jumpToVerse(target);
  } else {
    startRecitation(target);
  }
}

function nextVerse() {
  if (!rec.verses.length) return;
  var target = Math.min(rec.verses.length - 1, (rec.verseIdx >= 0 ? rec.verseIdx + 1 : 0));
  if (rec.audio) {
    jumpToVerse(target);
  } else {
    startRecitation(target);
  }
}

function adjustReciteSyncOffset(deltaSec, reset) {
  if (reset) {
    rec._timeOff = 0;
    showToast("تمت إعادة ضبط المزامنة التلقائية");
  } else {
    // إذا ضغط المستخدم "+0.5ث" لتأخير التظليل، نقلل _timeOff؛ وإذا ضغط "-0.5ث" لتقديم التظليل، نزيد _timeOff
    rec._timeOff = (rec._timeOff || 0) - deltaSec;
    var humanShift = -rec._timeOff;
    showToast("ضبط تظليل الآية: " + (humanShift > 0 ? "+" : "") + humanShift.toFixed(1) + " ثانية");
  }
  if (rec.playing) {
    rec.verseIdx = -1;
    reciteSync();
  }
}

function highlightVerse(idx) {
  var c = $("#reciteVerses");
  if (c) {
    c.querySelectorAll(".recite-verse.active").forEach(function(el) { el.classList.remove("active"); });
    var t = c.querySelector('.recite-verse[data-idx="' + idx + '"]');
    if (t) {
      t.classList.add("active");
      t.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }
  // مزامنة رقم صفحة المصحف وتظليل الآية المقروءة في صفحة المصحف أيضاً
  var vObj = rec.verses && rec.verses[idx];
  if (vObj) {
    if (vObj.page && vObj.page !== state.page) {
      renderPage(vObj.page);
      updateRecitePageLabel();
    }
    var pageContainer = $("#pageContent");
    if (pageContainer) {
      pageContainer.querySelectorAll(".ayah.active-recite").forEach(function(el) { el.classList.remove("active-recite"); });
      var pageAyah = pageContainer.querySelector('.ayah[data-sura="' + rec.surahNum + '"][data-aya="' + vObj.aya + '"]');
      if (pageAyah) pageAyah.classList.add("active-recite");
    }
  }
}

function jumpToVerse(idx) {
  if (idx < 0 || idx >= rec.verses.length) return;
  rec.verseIdx = idx;
  if (rec.audio) {
    if (rec._timings && idx < rec._timings.length) {
      rec.audio.currentTime = Math.max(0, rec._timings[idx] - (rec._timeOff || 0) + 0.05);
    } else if (isFinite(rec._syncDur) && rec._syncDur > 0) {
      rec.audio.currentTime = (idx / rec.verses.length) * rec._syncDur;
    }
  }
  highlightVerse(idx);
  updateVerseIndicator();
}

function updateVerseIndicator() {
  var vi = $("#reciteVerseIndicator");
  if (!vi) return;
  if (rec.verseIdx >= 0 && rec.verses[rec.verseIdx]) {
    vi.textContent = "الآية " + rec.verses[rec.verseIdx].aya;
  } else {
    vi.textContent = "—";
  }
}

function toggleRecitation() {
  if (rec.playing) {
    rec.playing = false;
    if (rec.audio) rec.audio.pause();
    stopReciteTick();
    var btn = $("#recitePlayBtn");
    if (btn) { btn.classList.remove("playing"); btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>'; }
  } else if (rec.audio && rec.audio.src) {
    rec.playing = true;
    rec.audio.play().catch(function(){});
    var btn2 = $("#recitePlayBtn");
    if (btn2) { btn2.classList.add("playing"); btn2.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'; }
    startReciteTick();
  } else {
    startRecitation();
  }
}

function stopRecitation() {
  rec.playing = false;
  stopReciteTick();
  if (rec.audio) { rec.audio.pause(); rec.audio.src = ""; rec.audio = null; }
  rec._syncDur = 0; rec._timings = []; rec.verseIdx = -1; rec._lastAdv = -1; rec._timeOff = 0;
  var pb = $("#reciteProgressBar");
  if (pb) pb.style.width = "0%";
  updateVerseIndicator();
  setReciteStatus("");
}

function updateRecitePageLabel() {
  var pl = $("#recitePageLabel");
  if (pl) pl.textContent = "الصفحة " + state.page;
}

function reciteGoToPage(delta) {
  var newPage = state.page + delta;
  if (newPage < 1 || newPage > TOTAL_PAGES) return;
  goTo(newPage);
  updateRecitePageLabel();
  var surah = getSurahByPage(newPage);
  var ss = $("#reciteSurahSelect");
  if (surah && surah.number !== rec.surahNum) {
    rec.surahNum = surah.number;
    if (ss) ss.value = surah.number;
    stopRecitation();
    var rn = $("#reciteReciterName");
    if (rn) rn.textContent = RECITE_RECITERS[rec.recIdx].name;
    loadSurahVerses(rec.surahNum).then(function(r) {
      rec.verses = r.verses;
      renderVerses(r.verses);
      var sn = $("#reciteSurahName");
      if (sn && r.surah) sn.textContent = "سورة " + r.surah.name + " [" + r.surah.number + "/114]";
    });
  }
}

function initRecitation() {
  var btn = $("#reciteBtn");
  if (btn) btn.addEventListener("click", openRecitePanel);
  var close = $("#closeRecite");
  if (close) close.addEventListener("click", closeRecitePanel);
  var playBtn = $("#recitePlayBtn");
  if (playBtn) playBtn.addEventListener("click", toggleRecitation);
  var sel = $("#reciteReciter");
  if (sel) sel.addEventListener("change", function() {
    rec.recIdx = parseInt(this.value, 10);
    var rn = $("#reciteReciterName");
    if (rn && RECITE_RECITERS[rec.recIdx]) rn.textContent = RECITE_RECITERS[rec.recIdx].name;
    fetchExactVerseTimings(rec.surahNum, RECITE_RECITERS[rec.recIdx]).then(function(timingRes) {
      rec._rawApiTimings = timingRes.data;
      rec._hasExactReciterTiming = timingRes.exact;
    });
    if (rec.playing) { stopRecitation(); startRecitation(); }
  });
  var repChk = $("#reciteRepeatSurah");
  var repWrap = $("#reciteRepeatWrap");
  if (repChk) {
    repChk.checked = rec.repeatSurah;
    if (repWrap) repWrap.classList.toggle("active", rec.repeatSurah);
    repChk.addEventListener("change", function() {
      rec.repeatSurah = !!repChk.checked;
      try { localStorage.setItem("sakina_repeat_surah", rec.repeatSurah ? "1" : "0"); } catch (_) {}
      if (repWrap) repWrap.classList.toggle("active", rec.repeatSurah);
      showToast(rec.repeatSurah ? "🔁 تم تفعيل تكرار السورة" : "تم إيقاف تكرار السورة");
    });
  }
  var prev = $("#recitePrev");
  if (prev) prev.addEventListener("click", prevVerse);
  var next = $("#reciteNext");
  if (next) next.addEventListener("click", nextVerse);
  var syncEarlier = $("#reciteSyncEarlier");
  if (syncEarlier) syncEarlier.addEventListener("click", function() { adjustReciteSyncOffset(-0.5, false); });
  var syncReset = $("#reciteSyncReset");
  if (syncReset) syncReset.addEventListener("click", function() { adjustReciteSyncOffset(0, true); });
  var syncLater = $("#reciteSyncLater");
  if (syncLater) syncLater.addEventListener("click", function() { adjustReciteSyncOffset(0.5, false); });
  var surahSel = $("#reciteSurahSelect");
  if (surahSel) surahSel.addEventListener("change", function() {
    reciteGoToSurah(parseInt(this.value, 10));
    var ss = $("#reciteSurahSelect");
    if (ss) ss.value = rec.surahNum;
  });
  var pagePrev = $("#recitePagePrev");
  if (pagePrev) pagePrev.addEventListener("click", function() { reciteGoToPage(-1); });
  var pageNext = $("#recitePageNext");
  if (pageNext) pageNext.addEventListener("click", function() { reciteGoToPage(1); });

  document.addEventListener("keydown", function(e) {
    var tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "r" || e.key === "R") {
      if (!rec.panel) rec.panel = $("#recitePanel");
      if (rec.panel && rec.panel.classList.contains("open")) closeRecitePanel();
      else openRecitePanel();
    }
  });
  rec.panel = $("#recitePanel");
  updateVerseIndicator();
}

// ─── Init ───
async function init() {
  if (!document.getElementById("pageContainer")) {
    log("Skipping init - not a mushaf page");
    return;
  }

  loadState();
  applyTheme(state.theme);
  applyContrast(state.contrast);
  await loadMetadata();
  populateSurahs();

  initEvents();
  initTouch();
  initKeyboard();
  initRecitation();

  renderPage(state.page);
  requestWakeLock();

  log("Mushaf (text-based) initialized, page " + state.page);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

window.MushafViewer = {
  goTo, nextPage, prevPage, toggleBookmark, toggleFullscreen,
  openSidebar, closeSidebar, openTafseer, closeTafseer,
  openSettings, closeSettings, openSearch, closeSearch,
  getPage: () => state.page,
  getSurah: () => getSurahByPage(state.page),
  getJuz: () => getJuzByPage(state.page),
};
})();
