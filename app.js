(() => {
"use strict";
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const ALADHAN = "https://api.aladhan.com/v1";
const PROXY = "/proxy?url=";
const SERVER = window.location.origin;

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function(ch) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
  });
}

function setDesktopPlaybackActive() {
  try {
    if (!window.sakinaDesktop || typeof window.sakinaDesktop.setPlaybackActive !== "function") return;
    var adhanEl = document.getElementById("adhanAudioPlayer");
    var adhanBusy = !!(adhanEl && !adhanEl.paused && !adhanEl.ended);
    var radioBusy = !!(_radioPlaying || (_radioAudio && !_radioAudio.paused && !_radioAudio.ended));
    var adhkarBusy = !!(_adhkarAudio && !_adhkarAudio.paused && !_adhkarAudio.ended);
    window.sakinaDesktop.setPlaybackActive(adhanBusy || radioBusy || adhkarBusy);
  } catch (e) {}
}

function sakinaLanguage() {
  return window.SakinaLanguage && window.SakinaLanguage.current === "en" ? "en" : "ar";
}

const RECITER_ID_NAMES = {
  r_afasy: "Mishary Alafasy", r_sudais: "Abdul Rahman Al-Sudais", r_ajamy: "Ahmed Al-Ajmi",
  r_shatri: "Abu Bakr Al-Shatri", r_harthy: "Abdul Mohsen Al-Harthy", r_ghamdi: "Saad Al-Ghamdi",
  r_hudhaify: "Ali Al-Hudhaifi", r_abkr: "Idris Abkar", r_johany: "Abdullah Al-Juhany",
  r_sufi: "Abdul Rashid Sufi", r_matrod: "Abdullah Al-Matrood", r_balilah: "Bandar Balilah",
  r_hussary: "Mahmoud Khalil Al-Hussary", r_minshawi: "Mohammed Siddiq Al-Minshawi",
  r_tablaway: "Mohammed Al-Tablawi", r_jibreel: "Mohammed Jibreel", r_yasserdosari: "Yasser Al-Dosari",
  r_maher: "Maher Al-Muaiqly", r_shuraim: "Saud Al-Shuraim", r_qatami: "Nasser Al-Qatami"
};

function prayerDisplayName(prayer) {
  return sakinaLanguage() === "en" ? (prayer.en || prayer.name || prayer.ar) : prayer.ar;
}

const ARABIC_ROMANIZATION = {
  "أ": "A", "إ": "I", "آ": "Aa", "ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh",
  "د": "d", "ذ": "dh", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z",
  "ع": "a", "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "a", "ة": "h", "ء": "", "ؤ": "w", "ئ": "y",
  "َ": "", "ً": "an", "ُ": "", "ٌ": "un", "ِ": "", "ٍ": "in", "ْ": "", "ّ": ""
};
const ROMANIZED_WORDS = {
  "إبراهيم": "Ibrahim", "الأخضر": "Al-Akhdar", "عبد": "Abdul", "الله": "Allah", "الرحمن": "Rahman", "السديس": "Al-Sudais",
  "مشاري": "Mishary", "العفاسي": "Alafasy", "أحمد": "Ahmed", "العجمي": "Al-Ajmi", "أبو": "Abu", "بكر": "Bakr", "الشاطري": "Al-Shatri",
  "ماهر": "Maher", "المعيقلي": "Al-Muaiqly", "سعد": "Saad", "الغامدي": "Al-Ghamdi", "ياسر": "Yasser", "الدوسري": "Al-Dosari",
  "ناصر": "Nasser", "القطامي": "Al-Qatami", "محمد": "Mohammed", "محمود": "Mahmoud", "خليل": "Khalil", "الحصري": "Al-Hussary",
  "المنشاوي": "Al-Minshawi", "الطبلاوي": "Al-Tablawi", "علي": "Ali", "الحذيفي": "Al-Hudhaifi", "عبدالله": "Abdullah",
  "سعود": "Saud", "الشريم": "Al-Shuraim", "فارس": "Fares", "عباد": "Abbad", "الحارثي": "Al-Harthy", "إدريس": "Idris", "أبكر": "Abkar"
};
function romanizeArabicName(value) {
  var raw = String(value || "").trim();
  if (!/[\u0600-\u06FF]/.test(raw)) return raw;
  return raw.split(/\s+/).map(function(word) {
    if (ROMANIZED_WORDS[word]) return ROMANIZED_WORDS[word];
    var text = Array.from(word).map(function(ch) { return ARABIC_ROMANIZATION[ch] !== undefined ? ARABIC_ROMANIZATION[ch] : ch; }).join("");
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  }).filter(Boolean).join(" ");
}

function stationDisplayName(station) {
  if (!station) return "";
  if (sakinaLanguage() !== "en") return station.name || "";
  if (station.nameEn && !/[\u0600-\u06FF]/.test(station.nameEn)) return station.nameEn;
  if (station.name_en && !/[\u0600-\u06FF]/.test(station.name_en)) return station.name_en;
  if (RECITER_ID_NAMES[station.id]) return "Quran Radio — " + RECITER_ID_NAMES[station.id];
  if (String(station.id || "").indexOf("mp3quran_") === 0) {
    return "Complete Quran — " + romanizeArabicName(String(station.name || "").replace(/^المصحف\s+كاملاً\s*-\s*/, ""));
  }
  if (/^راديو\s*/.test(station.name || "")) return "Quran Radio — " + romanizeArabicName(String(station.name).replace(/^راديو\s*/, ""));
  return romanizeArabicName(station.name) || "Quran Radio";
}

// اسم القارئ أو المادة بشكل واضح ومختصر لعرضه في القائمة بدون اجتزاء
function stationListTitle(station) {
  if (!station) return "";
  var full = stationDisplayName(station);
  if (sakinaLanguage() === "en") {
    return full
      .replace(/^Complete Quran\s*[—\-]\s*/i, "")
      .replace(/^Quran Radio\s*[—\-]\s*/i, "")
      .replace(/\s*\(Complete Quran\)\s*/i, "")
      .trim() || full;
  }
  var cleaned = String(full || "")
    .replace(/^المصحف\s+كاملاً\s*-\s*/, "")
    .replace(/^مصحف\s*-\s*/, "")
    .replace(/^تلاوات\s*-\s*/, "")
    .replace(/^راديو\s+/, "")
    .trim();
  // فصل الرواية الطويلة بين قوسين في نهاية الاسم لوضعها في السطر الفرعي وتجنب ازدحام اسم القارئ
  var riwayaMatch = cleaned.match(/^(.+?)\s*\(([^)]{8,})\)\s*$/);
  if (riwayaMatch && riwayaMatch[1].trim().length >= 4) {
    return riwayaMatch[1].trim();
  }
  return cleaned || full;
}

function stationCategory(station) {
  if (!station) return "radio";
  var id = String(station.id || "");
  var name = String(station.name || "");
  var genre = String(station.genre || "");
  var url = String(station.url || "");
  if (id.indexOf("nasheed_") === 0 || /أنشودة|انشودة|نشيد|أناشيد|ابتهال/.test(name + " " + genre)) return "nasheed";
  if (id.indexOf("dua_") === 0 || id.indexOf("adhkar_") === 0 || id.indexOf("hisn_") === 0 || /^r_(athkar|roqiah|eid)/.test(id) || id === "ruqyah" || /دعاء|أذكار|اذكار|رقية|تكبيرات/.test(name + " " + genre)) return "dua_adhkar";
  if (url.endsWith("/") || id.indexOf("mp3quran_") === 0 || /المصحف|تلاوة مختارة/.test(name + " " + genre)) return "mushaf";
  return "radio";
}

function stationDisplayGenre(station) {
  if (!station) return "";
  if (sakinaLanguage() === "en") {
    return station.genreEn || station.genre_en || (station.surahTotal ? ("Quran Recitation (" + station.surahTotal + " Surahs)") : "Live stream");
  }
  var full = String(station.name || "");
  var riwayaMatch = full.match(/\(([^)]{6,})\)\s*$/);
  var riwayaNote = riwayaMatch ? riwayaMatch[1].trim() : "";
  var cat = stationCategory(station);
  if (cat === "mushaf" && String(station.url || "").endsWith("/")) {
    var count = (Array.isArray(station.surahList) && station.surahList.length) ? station.surahList.length : (Number(station.surahTotal) || 114);
    var prefix = count >= 114 ? "المصحف كاملاً (114 سورة)" : ("تلاوات متوفرة (" + count + " سورة)");
    if (riwayaNote && prefix.indexOf(riwayaNote) === -1) return prefix + " · " + riwayaNote;
    return prefix;
  }
  if (/^راديو\s+/.test(full)) {
    return "إذاعة مباشرة على مدار الساعة" + (riwayaNote ? " · " + riwayaNote : "");
  }
  return station.genre || "بث مباشر";
}

function getStationSurahList(station) {
  if (station && Array.isArray(station.surahList) && station.surahList.length > 0) {
    return station.surahList;
  }
  var total = (station && Number(station.surahTotal) > 0 && Number(station.surahTotal) <= 114) ? Number(station.surahTotal) : 114;
  var list = [];
  for (var i = 1; i <= total; i++) list.push(i);
  return list;
}

function localizedText(arabic, english) {
  return sakinaLanguage() === "en" ? english : arabic;
}

const LOCATIONS = {
  Riyadh:  { lat: 24.7136, lng: 46.6753, tz: 3, label: "الرياض" },
  Makkah:  { lat: 21.3891, lng: 39.8579, tz: 3, label: "مكة المكرمة" },
  Madinah: { lat: 24.4672, lng: 39.6024, tz: 3, label: "المدينة المنورة" },
  Jeddah:  { lat: 21.4858, lng: 39.1925, tz: 3, label: "جدة" },
  Dammam:  { lat: 26.4207, lng: 50.0888, tz: 3, label: "الدمام" },
  Dubai:   { lat: 25.2048, lng: 55.2708, tz: 4, label: "دبي" },
  Cairo:   { lat: 30.0444, lng: 31.2357, tz: 2, label: "القاهرة" },
  London:  { lat: 51.5074, lng: -0.1278, tz: 0, label: "لندن" },
  NewYork: { lat: 40.7128, lng: -74.006, tz: -5, label: "نيويورك" },
};
const METHODS = { 4: "أم القرى", 3: "رابطة العالم الإسلامي", 2: "الهيئة المصرية", 1: "ISNA", 5: "العلوم الإسلامية", 12: "الاتحاد في فرنسا", 13: "ديانت", 14: "روسيا" };
const AZKAR_API_URL = "https://raw.githubusercontent.com/YousefAsalya/Islamic-Pro-azkar-API/main/data/ar.json";

let RADIO_STATIONS = [
  // ─── راديو القراء (بث مباشر من Qurango — موثوق) ───
  { id: "r_afasy", name: "راديو مشاري العفاسي", url: "https://backup.qurango.net/radio/mishary_alafasi", genre: "بث مباشر", icon: "📻" },
  { id: "r_sudais", name: "راديو عبد الرحمن السديس", url: "https://backup.qurango.net/radio/abdulrahman_alsudaes", genre: "بث مباشر", icon: "📻" },
  { id: "r_ajamy", name: "راديو أحمد العجمي", url: "https://backup.qurango.net/radio/ahmad_alajmy", genre: "بث مباشر", icon: "📻" },
  { id: "r_shatri", name: "راديو أبو بكر الشاطري", url: "https://backup.qurango.net/radio/shaik_abu_bakr_al_shatri", genre: "بث مباشر", icon: "📻" },
  { id: "r_harthy", name: "راديو عبد المحسن الحارثي", url: "https://backup.qurango.net/radio/abdulmohsin_alharthy", genre: "بث مباشر", icon: "📻" },
  { id: "r_hudhaify", name: "راديو علي الحذيفي", url: "https://backup.qurango.net/radio/ali_alhuthaifi", genre: "بث مباشر", icon: "📻" },
  { id: "r_abkr", name: "راديو إدريس أبكر", url: "https://backup.qurango.net/radio/idrees_abkr", genre: "بث مباشر", icon: "📻" },
  { id: "r_johany", name: "راديو عبد الله الجهني", url: "https://backup.qurango.net/radio/abdullah_aljohany", genre: "بث مباشر", icon: "📻" },
  { id: "r_sufi", name: "راديو عبد الرشيد صوفي", url: "https://backup.qurango.net/radio/abdulrasheed_soufi_assosi", genre: "بث مباشر", icon: "📻" },
  { id: "r_matrod", name: "راديو عبد الله المطرود", url: "https://backup.qurango.net/radio/abdullah_almattrod", genre: "بث مباشر", icon: "📻" },
  { id: "r_balilah", name: "راديو بندر بليلة", url: "https://backup.qurango.net/radio/bandar_balilah", genre: "بث مباشر", icon: "📻" },
  { id: "r_basit_mjwd", name: "راديو عبد الباسط (مجود)", url: "https://backup.qurango.net/radio/abdulbasit_abdulsamad_mojawwad", genre: "بث مباشر", icon: "📻" },
  { id: "r_hussary", name: "راديو الحصري", url: "https://backup.qurango.net/radio/mahmoud_khalil_alhussary", genre: "بث مباشر", icon: "📻" },
  { id: "r_minshawi", name: "راديو المنشاوي", url: "https://backup.qurango.net/radio/mohammed_siddiq_alminshawi", genre: "بث مباشر", icon: "📻" },
  { id: "r_tablaway", name: "راديو الطبلاوي", url: "https://backup.qurango.net/radio/mohammad_altablaway", genre: "بث مباشر", icon: "📻" },
  { id: "r_jibreel", name: "راديو محمد جبريل", url: "https://backup.qurango.net/radio/mohammed_jibreel", genre: "بث مباشر", icon: "📻" },
  { id: "r_mix", name: "البث المركّز - مزيج قراء", url: "https://backup.qurango.net/radio/mix", genre: "بث مباشر", icon: "🎙️" },
  // ─── راديو قراء جدد (مصدر Qurango) ───
  { id: "r_yasserdosari", name: "راديو ياسر الدوسري", url: "https://backup.qurango.net/radio/yasser_aldosari", genre: "بث مباشر", icon: "📻" },
  { id: "r_maher", name: "راديو ماهر المعيقلي", url: "https://backup.qurango.net/radio/maher", genre: "بث مباشر", icon: "📻" },
  { id: "r_shuraim", name: "راديو سعود الشريم", url: "https://backup.qurango.net/radio/saud_alshuraim", genre: "بث مباشر", icon: "📻" },
  { id: "r_akdr", name: "راديو إبراهيم الأخضر", url: "https://backup.qurango.net/radio/ibrahim_alakdar", genre: "بث مباشر", icon: "📻" },
  { id: "r_hawashi", name: "راديو أحمد الحواشي", url: "https://backup.qurango.net/radio/ahmad_alhawashi", genre: "بث مباشر", icon: "📻" },
  { id: "r_tunaiji", name: "راديو خليفة الطنيجي", url: "https://backup.qurango.net/radio/khalifa_altunaiji", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdulazizahmad", name: "راديو عبد العزيز الأحمد", url: "https://backup.qurango.net/radio/abdul_aziz_alahmad", genre: "بث مباشر", icon: "📻" },
  { id: "r_qatami", name: "راديو ناصر القطامي", url: "https://backup.qurango.net/radio/nasser_alqatami", genre: "بث مباشر", icon: "📻" },
  { id: "r_hani_rifai", name: "راديو هاني الرفاعي", url: "https://backup.qurango.net/radio/hani_arrifai", genre: "بث مباشر", icon: "📻" },
  { id: "r_basfer", name: "راديو عبد الله بصفر", url: "https://backup.qurango.net/radio/abdullah_basfer", genre: "بث مباشر", icon: "📻" },
  { id: "r_khayyat", name: "راديو عبد الله خياط", url: "https://backup.qurango.net/radio/abdullah_khayyat", genre: "بث مباشر", icon: "📻" },
  { id: "r_qasim", name: "راديو عبد المحسن القاسم", url: "https://backup.qurango.net/radio/abdulmohsen_alqasim", genre: "بث مباشر", icon: "📻" },
  { id: "r_obaikan", name: "راديو عبد المحسن العبيكان", url: "https://backup.qurango.net/radio/abdulmohsin_alobaikan", genre: "بث مباشر", icon: "📻" },
  { id: "r_ali_jaber", name: "راديو علي جابر", url: "https://backup.qurango.net/radio/ali_jaber", genre: "بث مباشر", icon: "📻" },
  { id: "r_khalid_qht", name: "راديو خالد القحطاني", url: "https://backup.qurango.net/radio/khaled_alqahtani", genre: "بث مباشر", icon: "📻" },
  { id: "r_adel_ryan", name: "راديو عادل ريان", url: "https://backup.qurango.net/radio/adel_ryyan", genre: "بث مباشر", icon: "📻" },
  { id: "r_nabil_rifai", name: "راديو نبيل الرفاعي", url: "https://backup.qurango.net/radio/nabil_al_rifay", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdulrahman_majed", name: "راديو عبد الرحمن الماجد", url: "https://backup.qurango.net/radio/abdulrahman_almajed", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdullah_kandari", name: "راديو عبد الله الكندري", url: "https://backup.qurango.net/radio/abdullah_alkandari", genre: "بث مباشر", icon: "📻" },
  { id: "r_saleh_habdan", name: "راديو صالح الهبدان", url: "https://backup.qurango.net/radio/saleh_alhabdan", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdullah_mousa", name: "راديو عبد الله الموسى", url: "https://backup.qurango.net/radio/abdullah_almousa", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdullah_khalaf", name: "راديو عبد الله الخلف", url: "https://backup.qurango.net/radio/abdullah_alkhalaf", genre: "بث مباشر", icon: "📻" },
  { id: "r_mohammad_abdullkarem", name: "راديو محمد عبد الكريم", url: "https://backup.qurango.net/radio/mohammad_abdullkarem", genre: "بث مباشر", icon: "📻" },
  { id: "r_mohanna", name: "راديو خالد المهنا", url: "https://backup.qurango.net/radio/khalid_almohana", genre: "بث مباشر", icon: "📻" },
  { id: "r_bader_turki", name: "راديو بدر التركي", url: "https://backup.qurango.net/radio/bader", genre: "بث مباشر", icon: "📻" },
  { id: "r_nasser_majed", name: "راديو ناصر الماجد", url: "https://backup.qurango.net/radio/nasser_almajed", genre: "بث مباشر", icon: "📻" },
  { id: "r_buajan", name: "راديو عبد الله البعيجان", url: "https://backup.qurango.net/radio/buajan", genre: "بث مباشر", icon: "📻" },
  // ─── إذاعات مباشرة (تحتاج بروكسي) ───
  { id: "islamicity", name: "إذاعة القرآن - IslamiCity", url: "http://mediaserver2.islamicity.com:8000/QuranRadio", genre: "بث مباشر 24/7", icon: "📻" },
  { id: "quran_saudi", name: "إذاعة القرآن - السعودية", url: "https://stream.radiojar.com/0tpy1h0kxtzuv", genre: "بث مباشر 24/7", icon: "📻" },
  { id: "makkah_live", name: "بث الحرم المكي مباشر", url: "https://stream.radiojar.com/8s5u5tpdtwzuv", genre: "بث مباشر", icon: "🕋" },
  // ─── إذاعات إسلامية جديدة ───
  { id: "shaarawi", name: "تفسير الإمام الشعراوي", url: "https://serverkw.quran-uni.com:8202/;*.mp3", genre: "تفسير", icon: "📖" },
  { id: "ruqyah", name: "الرقية الشرعية من القرآن", url: "https://serverkw.quran-uni.com:8028/;*.mp3", genre: "رقية شرعية", icon: "🤲" },
  { id: "quranradio_qatar", name: "إذاعة القرآن الكريم - قطر", nameEn: "Quran Radio — Qatar", url: "https://live.kwikmotion.com/qmcquranradiolive/quranradio/playlist.m3u8", genre: "إذاعة رسمية · أذكار وبرامج", genreEn: "Official radio · Adhkar and programs", icon: "📻", source: "Quran Radio Qatar" },
  { id: "quranradio_qatar_2", name: "إذاعة القرآن الكريم - قطر 2", nameEn: "Quran Radio — Qatar 2", url: "https://live.kwikmotion.com/qmcquranradio2live/quranradio2/playlist.m3u8", genre: "إذاعة رسمية · أذكار وبرامج", genreEn: "Official radio · Adhkar and programs", icon: "📻", source: "Quran Radio Qatar" },
  { id: "adhkar_mishary_full", name: "أذكار الصباح والمساء - مشاري العفاسي", nameEn: "Morning and Evening Adhkar — Mishary Alafasy", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_19.mp3", genre: "أذكار صوتية · Internet Archive", genreEn: "Audio adhkar · Internet Archive", icon: "🤲", source: "Internet Archive" },
  { id: "adhkar_mishary_morning", name: "أذكار الصباح - مشاري العفاسي", nameEn: "Morning Adhkar — Mishary Alafasy", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_03.mp3", genre: "أذكار الصباح · Internet Archive", genreEn: "Morning adhkar · Internet Archive", icon: "🌅", source: "Internet Archive" },
  { id: "adhkar_mishary_evening", name: "أذكار المساء - مشاري العفاسي", nameEn: "Evening Adhkar — Mishary Alafasy", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_04.mp3", genre: "أذكار المساء · Internet Archive", genreEn: "Evening adhkar · Internet Archive", icon: "🌙", source: "Internet Archive" },
  { id: "adhkar_fares_morning", name: "أذكار الصباح - فارس عباد", nameEn: "Morning Adhkar — Fares Abbad", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_05.mp3", genre: "أذكار الصباح · Internet Archive", genreEn: "Morning adhkar · Internet Archive", icon: "🌅", source: "Internet Archive" },
  { id: "adhkar_fares_evening", name: "أذكار المساء - فارس عباد", nameEn: "Evening Adhkar — Fares Abbad", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_06.mp3", genre: "أذكار المساء · Internet Archive", genreEn: "Evening adhkar · Internet Archive", icon: "🌙", source: "Internet Archive" },
  { id: "adhkar_qatami_daily", name: "أذكار اليوم والليلة - ناصر القطامي", nameEn: "Daily Adhkar — Nasser Al-Qatami", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_02.mp3", genre: "أذكار اليوم والليلة · Internet Archive", genreEn: "Daily adhkar · Internet Archive", icon: "🤲", source: "Internet Archive" },
  // ─── المصحف كاملاً (تحميل وتشغيل تلقائي للسور - mp3quran.net) ───
  { id: "muhammad_faqih", name: "المصحف كاملاً - محمد الفقيه", nameEn: "Complete Quran — Muhammad Al-Faqih", url: "https://cdn.mp3quran.net/audio/muhammad-faqih/r1/", genre: "المصحف كاملاً · حفص عن عاصم", genreEn: "Complete Quran · Hafs", icon: "🎙️", source: "MP3Quran", surahTotal: 114 },
  { id: "afasy", name: "المصحف كاملاً - مشاري العفاسي", url: "https://server8.mp3quran.net/afs/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "sudais", name: "المصحف كاملاً - عبد الرحمن السديس", url: "https://server11.mp3quran.net/sds/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "shuraym", name: "المصحف كاملاً - سعود الشريم", url: "https://server7.mp3quran.net/shur/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "hudhaify", name: "المصحف كاملاً - علي الحذيفي", url: "https://server9.mp3quran.net/hthfi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "basit", name: "المصحف كاملاً - عبد الباسط (حفص)", url: "https://server7.mp3quran.net/basit/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "husary", name: "المصحف كاملاً - محمود الحصري (حفص)", url: "https://server13.mp3quran.net/husr/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "minshawi", name: "المصحف كاملاً - محمد المنشاوي", url: "https://server10.mp3quran.net/minsh/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ajamy", name: "المصحف كاملاً - أحمد العجمي", url: "https://server10.mp3quran.net/ajm/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "qtami", name: "المصحف كاملاً - ناصر القطامي", url: "https://server6.mp3quran.net/qtm/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "akdr", name: "المصحف كاملاً - إبراهيم الأخضر", url: "https://server6.mp3quran.net/akdr/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "hazza", name: "تلاوات - هزاع البلوشي", url: "https://cdn.mp3quran.net/audio/hazza-balushi/r1/", genre: "تلاوات متوفرة (91 سورة)", icon: "🎙️", surahTotal: 91, surahList: [1,6,8,12,13,14,15,17,18,19,20,21,22,25,29,30,31,32,34,35,36,37,38,39,40,41,42,43,44,45,46,47,49,50,51,52,53,54,55,56,57,61,63,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "muaiqly", name: "المصحف كاملاً - ماهر المعيقلي", url: "https://server12.mp3quran.net/maher/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "shatri", name: "المصحف كاملاً - أبو بكر الشاطري", url: "https://server11.mp3quran.net/shatri/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ayyub", name: "المصحف كاملاً - محمد أيوب", url: "https://server8.mp3quran.net/ayyub/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ismail", name: "المصحف كاملاً - مصطفى إسماعيل", url: "https://server8.mp3quran.net/mustafa/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "jibreel", name: "المصحف كاملاً - محمد جبريل", url: "https://server8.mp3quran.net/jbrl/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "muhasny", name: "المصحف كاملاً - محمد المحيسني", url: "https://server11.mp3quran.net/mhsny/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "tablawy", name: "المصحف كاملاً - محمد الطبلاوي", url: "https://server12.mp3quran.net/tblawi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "balilah", name: "المصحف كاملاً - بندر بليلة", url: "https://server6.mp3quran.net/balilah/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "barrak", name: "تلاوات - محمد البراك", url: "https://cdn.mp3quran.net/audio/muhammad-barrak/r1/", genre: "تلاوات متوفرة (63 سورة)", icon: "🎙️", surahTotal: 63, surahList: [1,12,14,36,37,44,45,50,51,52,53,54,55,56,57,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "shanna", name: "المصحف كاملاً - إدريس أبكر", url: "https://server6.mp3quran.net/abkr/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "lohaidan", name: "المصحف كاملاً - محمد اللحيدان", url: "https://server8.mp3quran.net/lhdan/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "banna", name: "المصحف كاملاً - محمود علي البنا", url: "https://server8.mp3quran.net/bna/", genre: "المصحف كاملاً", icon: "🎙️" },
  // ─── مصحف كاملاً - قراء جدد (mp3quran.net) ───
  { id: "yasser_dosari", name: "المصحف كاملاً - ياسر الدوسري", url: "https://server11.mp3quran.net/yasser/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulmohsen_qasim", name: "المصحف كاملاً - عبد المحسن القاسم", url: "https://server8.mp3quran.net/qasm/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_basfer", name: "المصحف كاملاً - عبد الله بصفر", url: "https://server6.mp3quran.net/bsfr/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_khayyat", name: "المصحف كاملاً - عبد الله خياط", url: "https://server12.mp3quran.net/kyat/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "hani_rifai", name: "المصحف كاملاً - هاني الرفاعي", url: "https://server8.mp3quran.net/hani/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khalid_alqahtani", name: "المصحف كاملاً - خالد القحطاني", url: "https://server10.mp3quran.net/qht/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulbari_thubti", name: "المصحف كاملاً - عبد الباري الثبيتي", url: "https://server6.mp3quran.net/thubti/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulaziz_ahmad", name: "المصحف كاملاً - عبد العزيز الأحمد", url: "https://server11.mp3quran.net/a_ahmed/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khalifa_tunaiji", name: "المصحف كاملاً - خليفة الطنيجي", url: "https://server12.mp3quran.net/tnjy/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ali_jaber", name: "المصحف كاملاً - علي جابر", url: "https://server11.mp3quran.net/a_jbr/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_kandari", name: "المصحف كاملاً - عبد الله الكندري", url: "https://server10.mp3quran.net/Abdullahk/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulrahman_majed", name: "المصحف كاملاً - عبد الرحمن الماجد", url: "https://server10.mp3quran.net/a_majed/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmad_hawashi", name: "المصحف كاملاً - أحمد الحواشي", url: "https://server11.mp3quran.net/hawashi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmad_saber", name: "المصحف كاملاً - أحمد صابر", url: "https://server8.mp3quran.net/saber/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmad_naeena", name: "المصحف كاملاً - أحمد نعينع", url: "https://server11.mp3quran.net/ahmad_nu/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "saleh_habdan", name: "المصحف كاملاً - صالح الهبدان", url: "https://server6.mp3quran.net/habdan/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "fares_abbad", name: "المصحف كاملاً - فارس عباد", url: "https://server8.mp3quran.net/frs_a/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_mousa", name: "المصحف كاملاً - عبد الله الموسى", url: "https://server14.mp3quran.net/mousa/Rewayat-Hafs-A-n-Assem/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_khalaf", name: "المصحف كاملاً - عبد الله الخلف", url: "https://server14.mp3quran.net/khalf/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ibrahim_jormy", name: "المصحف كاملاً - إبراهيم الجرمي", url: "https://server11.mp3quran.net/jormy/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "salah_budair", name: "المصحف كاملاً - صلاح البدير", url: "https://server6.mp3quran.net/s_bud/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khalid_almohana", name: "المصحف كاملاً - خالد المهنا", url: "https://server11.mp3quran.net/mohna/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khalid_jaleel", name: "المصحف كاملاً - خالد الجليل", url: "https://server10.mp3quran.net/jleel/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "adel_ryan", name: "المصحف كاملاً - عادل ريان", url: "https://server8.mp3quran.net/ryan/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "adel_klbany", name: "المصحف كاملاً - عادل الكلباني", url: "https://server8.mp3quran.net/a_klb/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khaled_abdulkafi", name: "المصحف كاملاً - خالد عبد الكافي", url: "https://server11.mp3quran.net/kafi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "nabil_rifai", name: "المصحف كاملاً - نبيل الرفاعي", url: "https://server9.mp3quran.net/nabil/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "yasser_qurashi", name: "المصحف كاملاً - ياسر القرشي", url: "https://server9.mp3quran.net/qurashi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdullah_buajan", name: "المصحف كاملاً - عبد الله البعيجان", url: "https://server8.mp3quran.net/buajan/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmed_amer", name: "المصحف كاملاً - أحمد عامر", url: "https://server10.mp3quran.net/Aamer/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "khalid_shoraimy", name: "تلاوات - خالد الشريمي", url: "https://cdn.mp3quran.net/audio/khalid-shuraimi/r1/", genre: "تلاوات متوفرة (73 سورة)", icon: "🎙️", surahTotal: 73, surahList: [1,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "ibrahim_dosari", name: "المصحف كاملاً - إبراهيم الدوسري", url: "https://server10.mp3quran.net/ibrahim_dosri/Rewayat-Hafs-A-n-Assem/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmad_huth", name: "تلاوات - أحمد الحذيفي", url: "https://cdn.mp3quran.net/audio/ahmad-hudhaifi/r1/", genre: "تلاوات متوفرة (110 سورة)", icon: "🎙️", surahTotal: 110, surahList: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,34,35,36,38,39,41,42,43,44,45,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "zaki_daghistani", name: "المصحف كاملاً - زكي داغستاني", url: "https://server9.mp3quran.net/zaki/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "mohammad_abdullkarem", name: "المصحف كاملاً - محمد عبد الكريم", url: "https://server12.mp3quran.net/m_krm/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "bader_turki", name: "المصحف كاملاً - بدر التركي", url: "https://server10.mp3quran.net/bader/Rewayat-Hafs-A-n-Assem/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulmohsin_obaikan", name: "المصحف كاملاً - عبد المحسن العبيكان", url: "https://server12.mp3quran.net/obk/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "nasser_majed", name: "المصحف كاملاً - ناصر الماجد", url: "https://server14.mp3quran.net/nasser_almajed/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ahmad_saud", name: "تلاوات - أحمد سعود", url: "https://cdn.mp3quran.net/audio/ahmad-saud/r1/", genre: "تلاوات متوفرة (30 سورة)", icon: "🎙️", surahTotal: 30, surahList: [85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "shaban_seyad", name: "تلاوات - شعبان الصياد", url: "https://cdn.mp3quran.net/audio/shaban-sayyad/r1/", genre: "تلاوات متوفرة (65 سورة)", icon: "🎙️", surahTotal: 65, surahList: [2,3,4,5,6,7,9,10,11,12,13,16,17,19,20,21,22,24,26,27,28,29,32,33,35,38,40,41,42,43,45,46,47,52,53,54,59,60,67,68,69,77,78,79,80,81,82,87,88,89,90,91,92,94,95,96,97,98,99,100,101,102,103,104,105] },
  { id: "jamal_shaker", name: "المصحف كاملاً - جمال شاكر عبد الله", url: "https://server6.mp3quran.net/jamal/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "hamad_daghriri", name: "تلاوات - حمد الدغريري", url: "https://cdn.mp3quran.net/audio/hamad-daghriri/r1/", genre: "تلاوات متوفرة (88 سورة)", icon: "🎙️", surahTotal: 88, surahList: [1,2,12,13,19,21,23,27,29,31,36,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "sahl_yassen", name: "المصحف كاملاً - سهل ياسين", url: "https://server6.mp3quran.net/shl/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "akram_alaqmi", name: "المصحف كاملاً - أكرم العلاقمي", url: "https://server9.mp3quran.net/akrm/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "nasser_alosfor", name: "المصحف كاملاً - ناصر العصفور", url: "https://server14.mp3quran.net/alosfor/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ibrahim_jbreen", name: "تلاوات - إبراهيم الجبرين", url: "https://cdn.mp3quran.net/audio/ibrahim-jibreen/r1/", genre: "تلاوات متوفرة (107 سورة)", icon: "🎙️", surahTotal: 107, surahList: [1,2,3,4,6,7,8,10,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,30,31,32,33,34,35,36,37,38,39,40,41,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "majed_zamel", name: "المصحف كاملاً - ماجد الزامل", url: "https://server9.mp3quran.net/zaml/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "saleh_taleb", name: "تلاوات - صالح آل طالب", url: "https://cdn.mp3quran.net/audio/saleh-talib/r1/", genre: "تلاوات متوفرة (32 سورة)", icon: "🎙️", surahTotal: 32, surahList: [1,25,34,38,39,44,45,46,47,55,56,57,58,59,60,61,70,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86] },
  { id: "dawood_hamza", name: "المصحف كاملاً - داود حمزة", url: "https://server9.mp3quran.net/hamza/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "moeedh_harthi", name: "المصحف كاملاً - معيض الحارثي", url: "https://server8.mp3quran.net/harthi/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "ramadan_shakour", name: "تلاوات - رمضان شكور", url: "https://cdn.mp3quran.net/audio/ramadan-shakoor/r1/", genre: "تلاوات متوفرة (65 سورة)", icon: "🎙️", surahTotal: 65, surahList: [1,2,3,9,10,12,13,14,23,24,26,29,35,36,39,40,42,43,47,48,49,50,51,57,58,59,60,63,68,69,70,71,72,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,111,112,113,114] },
  { id: "fahad_otibi", name: "تلاوات - فهد العتيبي", url: "https://cdn.mp3quran.net/audio/fahad-otaibi/r1/", genre: "تلاوات متوفرة (8 سور)", icon: "🎙️", surahTotal: 8, surahList: [50,56,69,72,73,74,75,76] },
  { id: "fawaz_kaabi", name: "تلاوات - فواز الكعبي", url: "https://cdn.mp3quran.net/audio/fawaz-kaabi/r1/", genre: "تلاوات متوفرة (49 سورة)", icon: "🎙️", surahTotal: 49, surahList: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,22,23,25,26,27,28,29,30,33,35,36,39,40,41,49,54,55,56,57,58,59,62,63,66,67,73,78,87,109,112] },
  { id: "majd_onazi", name: "تلاوات - ماجد العنزي", url: "https://cdn.mp3quran.net/audio/majed-anazi/r1/", genre: "تلاوات متوفرة (113 سورة)", icon: "🎙️", surahTotal: 113, surahList: [1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "abdulwadod_haneef", name: "المصحف كاملاً - عبد الودود حنيف", url: "https://server8.mp3quran.net/wdod/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "walid_dlami", name: "تلاوات - وليد الدليمي", url: "https://cdn.mp3quran.net/audio/waleed-dulaimi/r1/", genre: "تلاوات متوفرة (58 سورة)", icon: "🎙️", surahTotal: 58, surahList: [1,8,11,12,17,19,31,37,39,41,45,48,49,50,51,52,53,54,63,70,75,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "zahrani", name: "المصحف كاملاً - عبد العزيز الزهراني", url: "https://server9.mp3quran.net/zahrani/", genre: "المصحف كاملاً", icon: "🎙️" },
  { id: "abdulaziz_sheim", name: "تلاوات - عبد العزيز سحيم", url: "https://cdn.mp3quran.net/audio/abdelaziz-sheim/r1/", genre: "تلاوات متوفرة (16 سورة) · مصدر رسمي", genreEn: "Available Recitations (16 Surahs) · Official source", icon: "🎙️", source: "MP3Quran", surahTotal: 16, surahList: [1,18,19,31,49,50,51,55,56,66,67,72,75,87,89,112] },
  // ─── قراء مطلوبون إضافياً ───
  { id: "abdulrahman_masad_selected", name: "عبد الرحمن مسعد - تلاوة مختارة", nameEn: "Abdul Rahman Massad — Selected recitation", url: "https://archive.org/download/010_20221110/010.mp3", genre: "تلاوة مختارة · Internet Archive", genreEn: "Selected recitation · Internet Archive", icon: "🎙️", source: "Internet Archive" },
  { id: "sherif_mostafa_selected", name: "شريف مصطفى - تلاوة مختارة", nameEn: "Sherif Mostafa — Selected recitation", url: "https://archive.org/download/Sherif-Mostafa/013.mp3", genre: "تلاوة مختارة · Internet Archive", genreEn: "Selected recitation · Internet Archive", icon: "🎙️", source: "Internet Archive" },
  { id: "bilal_derbali_unavailable", name: "بلال دربالي - الحزمة قيد التحقق", nameEn: "Bilal Derbali — package under verification", url: "", genre: "لا يوجد مصدر MP3 ثابت للتنزيل المحلي حالياً", genreEn: "No stable MP3 source available for local download", icon: "🎙️", source: "Sakina" },
  { id: "r_raad_alkurdi", name: "راديو رعد الكردي", nameEn: "Raad Al-Kurdi Radio", url: "https://cdn.mp3quran.net/audio/raad-kurdi/r1/", genre: "المصحف كاملاً · مصدر رسمي", genreEn: "Complete Quran · Official source", icon: "🎙️", source: "MP3Quran", surahTotal: 114 },
  // ─── تفسير (audio tafsir on mp3quran.net) ───
  { id: "tafseer_tabri", name: "الخلاصة من تفسير الطبري - صوتي", url: "https://server17.mp3quran.net/download/tafseer/tabri/", genre: "تفسير", icon: "📖" },
  // ─── هيثم الدخين ───
  { id: "haitham_dukhain", name: "المصحف كاملاً - هيثم الدخين", nameEn: "Complete Quran — Haitham Al-Dukhin", url: "https://cdn.mp3quran.net/audio/haitham-dukhain/r1/", genre: "المصحف كاملاً · MP3Quran", genreEn: "Complete Quran · MP3Quran", icon: "🎙️", surahTotal: 114, source: "MP3Quran", zeroPad: true },
  // ─── محمد هشام حسن: تلاوات موثقة من أرشيف عام (تلاوات مختارة وليست ختمة كاملة) ───
  { id: "mohamed_hesham_fatiha", name: "محمد هشام - سورة الفاتحة", nameEn: "Mohamed Hesham — Al-Fatihah", url: "https://archive.org/download/20240120_20240120_2207/001s%20%201%20%20%D8%A7%D9%84%D9%81%D8%A7%D8%AA%D8%AD%D8%A9.mp3", genre: "تلاوة مختارة · مصدر موثق", genreEn: "Selected recitation · Verified source", icon: "🎙️", source: "Internet Archive" },
  { id: "mohamed_hesham_baqarah", name: "محمد هشام - سورة البقرة", nameEn: "Mohamed Hesham — Al-Baqarah", url: "https://archive.org/download/20240120_20240120_2207/002%202%20%20%D8%B3%D9%88%D8%B1%D8%A9%20%D8%A7%D9%84%D8%A8%D9%82%D8%B1%D8%A9.mp3", genre: "تلاوة مختارة · مصدر موثق", genreEn: "Selected recitation · Verified source", icon: "🎙️", source: "Internet Archive" },
  { id: "mohamed_hesham_yusuf", name: "محمد هشام - سورة يوسف", nameEn: "Mohamed Hesham — Yusuf", url: "https://archive.org/download/20240120_20240120_2207/009%20%20%2012%20%D8%B3%D9%88%D8%B1%D8%A9%20%D9%8A%D9%88%D8%B3%D9%81%20%2B%20%D8%B3%D9%88%D8%B1%D8%A9%20%20%2B%20%D8%B3%D9%88%D8%B1%D8%A9%20%D8%A7%D9%84%D9%83%D9%87%D9%81.mp3", genre: "تلاوة مختارة · مصدر موثق", genreEn: "Selected recitation · Verified source", icon: "🎙️", source: "Internet Archive" },
  // ─── أنس الجهيم ───
  { id: "anas_juhaym", name: "المصحف كاملاً - أنس جلهوم", url: "https://server12.mp3quran.net/ajuhaym/Rewayat-Hafs-A-n-Assem/", genre: "المصحف كاملاً", icon: "🎙️" },
  // ─── إذاعات مباشرة جديدة (qurango موثوقة) ───
  { id: "r_yasser_alqurashi", name: "راديو ياسر القراشي", url: "https://backup.qurango.net/radio/yasser_alqurashi", genre: "بث مباشر", icon: "📻" },
  { id: "r_ibrahim_aldosari", name: "راديو إبراهيم الدوسري", url: "https://backup.qurango.net/radio/ibrahim_aldosari", genre: "بث مباشر", icon: "📻" },
  { id: "r_adelel_alkhalbany", name: "راديو عادل الخالباني", url: "https://backup.qurango.net/radio/adel_alkhalbany", genre: "بث مباشر", icon: "📻" },
  { id: "r_salah_alhashim", name: "راديو صالح الحشيم", url: "https://backup.qurango.net/radio/salah_alhashim", genre: "بث مباشر", icon: "📻" },
  { id: "r_yousef_alshoaey", name: "راديو يوسف الشويعر", url: "https://backup.qurango.net/radio/yousef_alshoaey", genre: "بث مباشر", icon: "📻" },
  // ─── قراء إضافيون (qurango موثوق) ───
  { id: "r_ahmad_saber", name: "راديو أحمد صابر", url: "https://backup.qurango.net/radio/ahmad_saber", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmad_nauina", name: "راديو أحمد نعينع", url: "https://backup.qurango.net/radio/ahmad_nauina", genre: "بث مباشر", icon: "📻" },
  { id: "r_akram_alalaqmi", name: "راديو أكرم العلاقمي", url: "https://backup.qurango.net/radio/akram_alalaqmi", genre: "بث مباشر", icon: "📻" },
  { id: "r_tawfeeq_assayegh", name: "راديو توفيق الصايغ", url: "https://backup.qurango.net/radio/tawfeeq_assayegh", genre: "بث مباشر", icon: "📻" },
  { id: "r_jamal_shaker", name: "راديو جمال شاكر عبدالله", url: "https://backup.qurango.net/radio/jamal_shaker_abdullah", genre: "بث مباشر", icon: "📻" },
  { id: "r_khalid_abdulkafi", name: "راديو خالد عبدالكافي", url: "https://backup.qurango.net/radio/khalid_abdulkafi", genre: "بث مباشر", icon: "📻" },
  { id: "r_sayeed_ramadan", name: "راديو سيد رمضان", url: "https://backup.qurango.net/radio/sayeed_ramadan", genre: "بث مباشر", icon: "📻" },
  { id: "r_shirazad_taher", name: "راديو شيرزاد طاهر", url: "https://backup.qurango.net/radio/shirazad_taher", genre: "بث مباشر", icon: "📻" },
  { id: "r_saber_abdulhakm", name: "راديو صابر عبدالحكم", url: "https://backup.qurango.net/radio/saber_abdulhakm", genre: "بث مباشر", icon: "📻" },
  { id: "r_salah_albudair", name: "راديو صلاح البدير", url: "https://backup.qurango.net/radio/salah_albudair", genre: "بث مباشر", icon: "📻" },
  { id: "r_slaah_bukhatir", name: "راديو صلاح بو خاطر", url: "https://backup.qurango.net/radio/slaah_bukhatir", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdelbari_mohammad", name: "راديو عبدالبارئ محمد", url: "https://backup.qurango.net/radio/abdulbari_mohammad", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdulhadi_kanakeri", name: "راديو عبدالهادي كناكري", url: "https://backup.qurango.net/radio/abdulhadi_kanakeri", genre: "بث مباشر", icon: "📻" },
  { id: "r_abdulwadood_haneef", name: "راديو عبدالودود حنيف", url: "https://backup.qurango.net/radio/abdulwadood_haneef", genre: "بث مباشر", icon: "📻" },
  { id: "r_ali_hajjaj", name: "راديو علي حجاج السواسي", url: "https://backup.qurango.net/radio/ali_hajjaj_alsouasi", genre: "بث مباشر", icon: "📻" },
  { id: "r_emad_hafez", name: "راديو عماد زاهد حافظ", url: "https://backup.qurango.net/radio/emad_hafez", genre: "بث مباشر", icon: "📻" },
  { id: "r_omar_alqazabri", name: "راديو عمر القزابري", url: "https://backup.qurango.net/radio/omar_alqazabri", genre: "بث مباشر", icon: "📻" },
  { id: "r_neamah_alhassan", name: "راديو نعمة الحسن", url: "https://backup.qurango.net/radio/neamah_alhassan", genre: "بث مباشر", icon: "📻" },
  { id: "r_waleed_alnaehi", name: "راديو وليد النائحي", url: "https://backup.qurango.net/radio/waleed_alnaehi", genre: "بث مباشر", icon: "📻" },
  { id: "r_yasser_almazroyee", name: "راديو ياسر المزرعي", url: "https://backup.qurango.net/radio/yasser_almazroyee", genre: "بث مباشر", icon: "📻" },
  { id: "r_yahya_hawwa", name: "راديو يحيى حوى", url: "https://backup.qurango.net/radio/yahya_hawwa", genre: "بث مباشر", icon: "📻" },
  { id: "r_mahmoud_albanna", name: "راديو محمود علي البنا", url: "https://backup.qurango.net/radio/mahmoud_ali__albanna", genre: "بث مباشر", icon: "📻" },
  { id: "r_mahmoud_alsheimy", name: "راديو محمود الشيمي", url: "https://backup.qurango.net/radio/mahmood_alsheimy", genre: "بث مباشر", icon: "📻" },
  { id: "r_mousa_bilal", name: "راديو موسى بالال", url: "https://backup.qurango.net/radio/mousa_bilal", genre: "بث مباشر", icon: "📻" },
  { id: "r_hatem_fareed", name: "راديو حاتم فريد الوعر", url: "https://backup.qurango.net/radio/hatem_fareed_alwaer", genre: "بث مباشر", icon: "📻" },
  { id: "r_mahmood_alrifai", name: "راديو محمود الرفاعي", url: "https://backup.qurango.net/radio/mahmood_al_rifai", genre: "بث مباشر", icon: "📻" },
  { id: "r_moeedh_alharthi", name: "راديو معيد الحارثي", url: "https://backup.qurango.net/radio/moeedh_alharthi", genre: "بث مباشر", icon: "📻" },
  { id: "r_mohammad_rashad", name: "راديو محمد رشاد الشريف", url: "https://backup.qurango.net/radio/mohammad_rashad_alshareef", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmad_khader", name: "راديو أحمد خضر الطربلسي", url: "https://backup.qurango.net/radio/ahmad_khader_altarabulsi", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmed_altrabulsi", name: "راديو أحمد الطربلسي", url: "https://backup.qurango.net/radio/ahmed_altrabulsi", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmed_amer", name: "راديو أحمد عامر", url: "https://backup.qurango.net/radio/ahmed_amer", genre: "بث مباشر", icon: "📻" },
  { id: "r_hitham_aljadani", name: "راديو هيثم الجداني", url: "https://backup.qurango.net/radio/hitham_aljadani", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmad_shaheen", name: "راديو أحمد خليل شاهين", url: "https://backup.qurango.net/radio/ahmad_shaheen", genre: "بث مباشر", icon: "📻" },
  { id: "r_ahmad_deban", name: "راديو أحمد ديبان", url: "https://backup.qurango.net/radio/ahmad_deban", genre: "بث مباشر", icon: "📻" },
  { id: "r_alfateh_alzubair", name: "راديو الفتح محمد الزبير", url: "https://backup.qurango.net/radio/alfateh_alzubair", genre: "بث مباشر", icon: "📻" },
  { id: "r_tareq_daawob", name: "راديو طارق عبدالغني دعوب", url: "https://backup.qurango.net/radio/tareq_abdulgani_daawob", genre: "بث مباشر", icon: "📻" },
  { id: "r_addokali_alalim", name: "راديو الدوكالي محمد العليم", url: "https://backup.qurango.net/radio/addokali_mohammad_alalim", genre: "بث مباشر", icon: "📻" },
  { id: "r_majed_alzamel", name: "راديو ماجد الزامل", url: "https://backup.qurango.net/radio/majed_alzamel", genre: "بث مباشر", icon: "📻" },
  { id: "r_nasser_alosfor", name: "راديو ناصر العسفور", url: "https://backup.qurango.net/radio/nasser_alosfor", genre: "بث مباشر", icon: "📻" },
  { id: "r_a_alshahhat", name: "راديو عبدالرحمن الشحات", url: "https://backup.qurango.net/radio/a_alshahhat", genre: "بث مباشر", icon: "📻" },
  { id: "r_a_sheim", name: "راديو عبدالعزيز سحيم", url: "https://backup.qurango.net/radio/a_sheim", genre: "بث مباشر", icon: "📻" },
  { id: "r_yousef_bin_noah", name: "راديو يوسف بن نوح أحمد", url: "https://backup.qurango.net/radio/yousef_bin_noah_ahmad", genre: "بث مباشر", icon: "📻" },
  { id: "r_mustafa_allahoni", name: "راديو مصطفى اللاهوني", url: "https://backup.qurango.net/radio/mustafa_allahoni", genre: "بث مباشر", icon: "📻" },
  { id: "r_mustafa_raad", name: "راديو مصطفى رعد العزاوي", url: "https://backup.qurango.net/radio/mustafa_raad_alazawy", genre: "بث مباشر", icon: "📻" },
  { id: "r_ali_alhuthaifi_qalon", name: "راديو علي الحذيفي (قالون)", url: "https://backup.qurango.net/radio/ali_alhuthaifi_qalon", genre: "بث مباشر", icon: "📻" },
  { id: "r_alzain_ahmad", name: "راديو الزين محمد أحمد", url: "https://backup.qurango.net/radio/alzain_mohammad_ahmad", genre: "بث مباشر", icon: "📻" },
  { id: "r_alqaria_yassen", name: "راديو القارئ ياسين", url: "https://backup.qurango.net/radio/alqaria_yassen", genre: "بث مباشر", icon: "📻" },
  { id: "r_aloyoon_alkoshi", name: "راديو العيون الكوشي", url: "https://backup.qurango.net/radio/aloyoon_alkoshi", genre: "بث مباشر", icon: "📻" },
  { id: "r_zaki_daghistani", name: "راديو زكي داغستاني", url: "https://backup.qurango.net/radio/zaki_daghistani", genre: "بث مباشر", icon: "📻" },
  { id: "r_hussary_mojawwad", name: "راديو الحصري (مجود)", url: "https://backup.qurango.net/radio/mahmoud_khalil_alhussary_mojawwad", genre: "بث مباشر", icon: "📻" },
  { id: "r_hussary_warsh", name: "راديو الحصري (ورش)", url: "https://backup.qurango.net/radio/mahmoud_khalil_alhussary_warsh", genre: "بث مباشر", icon: "📻" },
  { id: "r_basit_warsh", name: "راديو عبدالباسط (ورش)", url: "https://backup.qurango.net/radio/abdulbasit_abdulsamad_warsh", genre: "بث مباشر", icon: "📻" },
  { id: "r_basit_hafs", name: "راديو عبدالباسط (حفص)", url: "https://backup.qurango.net/radio/abdulbasit_abdulsamad", genre: "بث مباشر", icon: "📻" },
  { id: "r_soufi_khalaf", name: "راديو عبدالرشيد صوفي (خلف)", url: "https://backup.qurango.net/radio/abdulrasheed_soufi_khalaf", genre: "بث مباشر", icon: "📻" },
  { id: "r_minshawi_mojawwad", name: "راديو المنشاوي (مجود)", url: "https://backup.qurango.net/radio/mohammed_siddiq_alminshawi_mojawwad", genre: "بث مباشر", icon: "📻" },
  { id: "r_maher_shakhashero", name: "راديو ماهر شخاشيرو", url: "https://backup.qurango.net/radio/maher_shakhashero", genre: "بث مباشر", icon: "📻" },
  { id: "r_almukhtasar_siyra", name: "المختصر في السيرة النبوية", url: "https://backup.qurango.net/radio/almukhtasar_fi_alsiyra", genre: "سيرة نبوية", icon: "📖" },
  { id: "r_fi_zilal_alsiyra", name: "في ظل السيرة النبوية - سيد قطب", url: "https://backup.qurango.net/radio/fi_zilal_alsiyra", genre: "سيرة نبوية", icon: "📖" },
  { id: "r_sahih_bukhari", name: "صحيح البخاري", url: "https://backup.qurango.net/radio/saheh-bokharee", genre: "حديث", icon: "📖" },
  { id: "r_sahih_muslim", name: "صحيح مسلم", url: "https://backup.qurango.net/radio/saheh-muslim", genre: "حديث", icon: "📖" },
  { id: "r_riyad_salihin", name: "رياض الصالحين", url: "https://backup.qurango.net/radio/riyad", genre: "حديث", icon: "📖" },
  { id: "r_shamail", name: "الشمائل المحمدية", url: "https://backup.qurango.net/radio/shmaeel", genre: "سيرة نبوية", icon: "📖" },
  { id: "r_alanbiya", name: "قصص الأنبياء", url: "https://backup.qurango.net/radio/alanbiya", genre: "قصص", icon: "📖" },
  { id: "r_tafseer", name: "تفسير القرآن الكريم", url: "https://backup.qurango.net/radio/tafseer", genre: "تفسير", icon: "📖" },
  { id: "r_mukhtasar_tafsir", name: "المختصر في تفسير القرآن", url: "https://backup.qurango.net/radio/mukhtasartafsir", genre: "تفسير", icon: "📖" },
  { id: "r_gareeb_quran", name: "تفسير غريب القرآن", url: "https://backup.qurango.net/radio/gareeb-quran", genre: "تفسير", icon: "📖" },
  { id: "r_tabri", name: "الخلاصة من تفسير الطبري", url: "https://backup.qurango.net/radio/tabri", genre: "تفسير", icon: "📖" },
  { id: "r_bin_baz_fiqh", name: "الاختيارات الفقهية لابن باز", url: "https://backup.qurango.net/radio/alaikhtiarat_alfiqhayh_bin_baz", genre: "فقه", icon: "📖" },
  { id: "r_athaabah", name: "صور من حياة الصحابة", url: "https://backup.qurango.net/radio/sahabah", genre: "سيرة صحابة", icon: "📖" },
  { id: "r_sakeenah", name: "آيات السكينة", url: "https://backup.qurango.net/radio/sakeenah", genre: "قرآن", icon: "🤲" },
  { id: "r_tarateel", name: "تراتيل قصيرة متميزة", url: "https://backup.qurango.net/radio/tarateel", genre: "قرآن", icon: "🤲" },
  { id: "r_albaqarah", name: "سورة البقرة - متعددة القراء", url: "https://backup.qurango.net/radio/albaqarah", genre: "سورة", icon: "🤲" },
  { id: "r_surah_mulk", name: "سورة الملك - تشغيل مستمر", url: "https://backup.qurango.net/radio/Surah_Al-Mulk", genre: "سورة", icon: "🤲" },
  { id: "r_fatwa", name: "إذاعة الفتوى العامة", url: "https://backup.qurango.net/radio/fatwa", genre: "فتاوى", icon: "📖" },
  { id: "r_sneineh", name: "أحمد أبوسنينة", url: "https://backup.qurango.net/radio/sneineh", genre: "إلقان", icon: "📻" },
  { id: "r_qeniwa", name: "محمد الأمين قنيوة", url: "https://backup.qurango.net/radio/qeniwa", genre: "إلقان", icon: "📻" },
  { id: "r_ramadan", name: "فضل شهر رمضان", url: "https://backup.qurango.net/radio/ramadan", genre: "رمضان", icon: "📖" },
  // ─── إذاعات إضافية (مصادر موثوقة) ───
  { id: "radio_quraan", name: "راديو القرآن - Radio Quraan", url: "https://radio.radioquraan.com:9994/stream", genre: "بث مباشر", icon: "📻" },
  { id: "radio_islam", name: "راديو الإيمان - Radio Islam", url: "http://ec6.yesstreaming.net:3320/stream", genre: "بث مباشر", icon: "📻" },
  { id: "quran_soul", name: "Quran For The Soul", url: "http://104.7.66.64:8095/;", genre: "بث مباشر", icon: "📻" },
  { id: "khatm_quran", name: "Khatm Al Quran", url: "http://eu1.bilalbox.com:1380/stream", genre: "بث مباشر", icon: "📻" },
  // ─── قراء إضافيون وتلاوات متوفرة من mp3quran ───
  { id: "salman_oteibi", name: "تلاوات - سلمان العتيبي", url: "https://cdn.mp3quran.net/audio/salman-otaibi/r1/", genre: "تلاوات متوفرة (75 سورة)", icon: "🎙️", surahTotal: 75, surahList: [1,2,3,10,11,14,19,23,25,32,36,38,39,40,46,48,50,52,55,56,58,59,61,62,63,64,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "hussain_ashshaikh", name: "تلاوات - حسين آل الشيخ", url: "https://cdn.mp3quran.net/audio/hussain-sheikh/r1/", genre: "تلاوات متوفرة (59 سورة)", icon: "🎙️", surahTotal: 59, surahList: [2,8,13,14,22,32,36,38,44,45,49,50,54,55,56,57,62,63,64,65,66,72,73,75,76,77,78,79,80,81,82,85,87,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114] },
  { id: "abdulrahman_aloosi", name: "المصحف كاملاً - عبدالرحمن العوسي", url: "https://server6.mp3quran.net/aloosi/", genre: "المصحف كاملاً", icon: "🎙️" },
  // ─── إذاعات الأذكار والرقية والتكبيرات المباشرة (Qurango) ───
  { id: "r_athkar_sabah", name: "إذاعة أذكار الصباح", nameEn: "Morning Adhkar Radio", url: "https://qurango.net/radio/athkar_sabah", genre: "إذاعة أذكار الصباح · بث مباشر", genreEn: "Morning Adhkar · Live Radio", icon: "🌅", source: "MP3Quran" },
  { id: "r_athkar_masa", name: "إذاعة أذكار المساء", nameEn: "Evening Adhkar Radio", url: "https://qurango.net/radio/athkar_masa", genre: "إذاعة أذكار المساء · بث مباشر", genreEn: "Evening Adhkar · Live Radio", icon: "🌙", source: "MP3Quran" },
  { id: "r_roqiah", name: "إذاعة الرقية الشرعية", nameEn: "Al-Ruqyah Al-Shariyah Radio", url: "https://qurango.net/radio/roqiah", genre: "إذاعة الرقية الشرعية · بث مباشر", genreEn: "Ruqyah · Live Radio", icon: "🤲", source: "MP3Quran" },
  { id: "r_eid_takbeer", name: "إذاعة تكبيرات العيد", nameEn: "Eid Takbeerat Radio", url: "https://qurango.net/radio/eid", genre: "تكبيرات العيد · بث مباشر", genreEn: "Eid Takbeerat · Live Radio", icon: "🕋", source: "MP3Quran" },
  { id: "r_salma", name: "إذاعة تلاوات خاشعة ومؤثرة", nameEn: "Humble Recitations Radio", url: "https://qurango.net/radio/salma", genre: "تلاوات خاشعة · بث مباشر", genreEn: "Humble Recitations · Live Radio", icon: "🤲", source: "MP3Quran" },
  // ─── تسجيلات الأدعية المشهورة وأدعية الحرمين والقنوت وختم القرآن ───
  { id: "dua_sudais_khatm", name: "دعاء ختم القرآن الكريم - عبد الرحمن السديس", nameEn: "Khatm Al-Quran Dua — Abdul Rahman Al-Sudais", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/015--_up_by_muslem.mp3", genre: "أدعية الحرم المكي · دعاء ختم القرآن", genreEn: "Makkah Haram Dua · Khatm Al-Quran", icon: "🤲", source: "Internet Archive" },
  { id: "dua_sudais_laylat_qadr", name: "دعاء ليلة القدر من الحرم المكي - عبد الرحمن السديس", nameEn: "Laylat Al-Qadr Dua — Abdul Rahman Al-Sudais", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/134-1433_up_by_muslem.mp3", genre: "أدعية الحرم المكي · ليلة القدر", genreEn: "Makkah Haram Dua · Laylat Al-Qadr", icon: "🕋", source: "Internet Archive" },
  { id: "dua_muaiqly_ramadan", name: "دعاء القنوت في رمضان - ماهر المعيقلي", nameEn: "Ramadan Qunoot Dua — Maher Al-Muaiqly", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/027-61434-_up_by_muslem.mp3", genre: "أدعية الحرم المكي · دعاء القنوت", genreEn: "Makkah Haram Dua · Qunoot", icon: "🤲", source: "Internet Archive" },
  { id: "dua_muaiqly_khushoo", name: "دعاء خاشع مؤثر - ماهر المعيقلي", nameEn: "Humble Dua — Maher Al-Muaiqly", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/063-_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء خاشع", genreEn: "Famous Duas · Maher Al-Muaiqly", icon: "🤲", source: "Internet Archive" },
  { id: "dua_dosari_qunoot", name: "دعاء القنوت - ياسر الدوسري", nameEn: "Qunoot Dua — Yasser Al-Dosari", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/003--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء القنوت", genreEn: "Famous Duas · Qunoot", icon: "🤲", source: "Internet Archive" },
  { id: "dua_qatami_qunoot", name: "دعاء القنوت المؤثر - ناصر القطامي", nameEn: "Qunoot Dua — Nasser Al-Qatami", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/133---_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء القنوت", genreEn: "Famous Duas · Qunoot", icon: "🤲", source: "Internet Archive" },
  { id: "dua_afasy_dua", name: "دعاء خاشع - مشاري راشد العفاسي", nameEn: "Humble Dua — Mishary Alafasy", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/119-_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء خاشع", genreEn: "Famous Duas · Mishary Alafasy", icon: "🤲", source: "Internet Archive" },
  { id: "dua_abkar_dua", name: "دعاء خاشع مبكي - إدريس أبكر", nameEn: "Humble Dua — Idris Abkar", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/115-_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء خاشع", genreEn: "Famous Duas · Idris Abkar", icon: "🤲", source: "Internet Archive" },
  { id: "dua_barrak_qunoot", name: "دعاء القنوت - محمد البراك", nameEn: "Qunoot Dua — Muhammad Al-Barrak", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/055--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء القنوت", genreEn: "Famous Duas · Muhammad Al-Barrak", icon: "🤲", source: "Internet Archive" },
  { id: "dua_ajamy_khatm", name: "دعاء ختم القرآن الكريم - أحمد العجمي", nameEn: "Khatm Al-Quran Dua — Ahmed Al-Ajmi", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/006--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء ختم القرآن", genreEn: "Famous Duas · Khatm Al-Quran", icon: "🤲", source: "Internet Archive" },
  { id: "dua_jibreel_khatm", name: "دعاء ختم القرآن وليلة القدر - محمد جبريل", nameEn: "Laylat Al-Qadr Dua — Muhammad Jibreel", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/021--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء ليلة القدر", genreEn: "Famous Duas · Muhammad Jibreel", icon: "🤲", source: "Internet Archive" },
  { id: "dua_hudhaify_khatm", name: "دعاء ختم القرآن بالحرم النبوي - علي الحذيفي", nameEn: "Madinah Haram Khatm Dua — Ali Al-Hudhaifi", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/024-1-_up_by_muslem.mp3", genre: "أدعية الحرم النبوي · دعاء ختم القرآن", genreEn: "Madinah Haram Dua · Khatm Al-Quran", icon: "🕌", source: "Internet Archive" },
  { id: "dua_shuraim_qunoot", name: "دعاء القنوت من الحرم المكي - سعود الشريم", nameEn: "Makkah Haram Qunoot — Saud Al-Shuraim", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/060-1-_up_by_muslem.mp3", genre: "أدعية الحرم المكي · دعاء القنوت", genreEn: "Makkah Haram Dua · Qunoot", icon: "🕋", source: "Internet Archive" },
  { id: "dua_ali_jaber_qunoot", name: "دعاء القنوت من الحرم المكي - علي جابر", nameEn: "Makkah Haram Qunoot — Ali Jaber", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/052--_up_by_muslem.mp3", genre: "أدعية الحرم المكي · دعاء القنوت", genreEn: "Makkah Haram Dua · Ali Jaber", icon: "🕋", source: "Internet Archive" },
  { id: "dua_qasim_qunoot", name: "دعاء القنوت من الحرم النبوي - عبد المحسن القاسم", nameEn: "Madinah Haram Qunoot — Abdul Mohsen Al-Qasim", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/002--_up_by_muslem.mp3", genre: "أدعية الحرم النبوي · دعاء القنوت", genreEn: "Madinah Haram Dua · Qunoot", icon: "🕌", source: "Internet Archive" },
  { id: "dua_hani_rifai_khatm", name: "دعاء ختم القرآن الكريم - هاني الرفاعي", nameEn: "Khatm Al-Quran Dua — Hani Al-Rifai", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/068--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء ختم القرآن", genreEn: "Famous Duas · Hani Al-Rifai", icon: "🤲", source: "Internet Archive" },
  { id: "dua_bukhatir_khatm", name: "دعاء ختم القرآن الكريم - صلاح بو خاطر", nameEn: "Khatm Al-Quran Dua — Salah Bukhatir", url: "https://archive.org/download/Du3a_uP_bY_mUSLEm/011--_up_by_muslem.mp3", genre: "أدعية مشهورة · دعاء ختم القرآن", genreEn: "Famous Duas · Salah Bukhatir", icon: "🤲", source: "Internet Archive" },
  // ─── تسجيلات الأذكار الصوتية الإضافية ───
  { id: "adhkar_afasy_sleep", name: "أذكار النوم - مشاري العفاسي", nameEn: "Sleep Adhkar — Mishary Alafasy", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_11.mp3", genre: "أذكار النوم · صوتي", genreEn: "Sleep Adhkar · Audio", icon: "🌙", source: "Internet Archive" },
  { id: "adhkar_afasy_wakeup", name: "أذكار الاستيقاظ من النوم - مشاري العفاسي", nameEn: "Waking Up Adhkar — Mishary Alafasy", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_23.mp3", genre: "أذكار الاستيقاظ · صوتي", genreEn: "Waking Up Adhkar · Audio", icon: "🌅", source: "Internet Archive" },
  { id: "adhkar_jibreel_morning", name: "أذكار الصباح - محمد جبريل", nameEn: "Morning Adhkar — Muhammad Jibreel", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_07.mp3", genre: "أذكار الصباح · صوتي", genreEn: "Morning Adhkar · Audio", icon: "🌅", source: "Internet Archive" },
  { id: "adhkar_jibreel_evening", name: "أذكار المساء - محمد جبريل", nameEn: "Evening Adhkar — Muhammad Jibreel", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_08.mp3", genre: "أذكار المساء · صوتي", genreEn: "Evening Adhkar · Audio", icon: "🌙", source: "Internet Archive" },
  { id: "adhkar_otaibi_morning", name: "أذكار الصباح - سلمان العتيبي", nameEn: "Morning Adhkar — Salman Al-Otaibi", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_22.mp3", genre: "أذكار الصباح · صوتي", genreEn: "Morning Adhkar · Audio", icon: "🌅", source: "Internet Archive" },
  { id: "adhkar_otaibi_evening", name: "أذكار المساء - سلمان العتيبي", nameEn: "Evening Adhkar — Salman Al-Otaibi", url: "https://archive.org/download/adkar_up_by_ayoub-islam/athkar_21.mp3", genre: "أذكار المساء · صوتي", genreEn: "Evening Adhkar · Audio", icon: "🌙", source: "Internet Archive" },
  // ─── الأناشيد والابتهالات الإسلامية الهادئة ───
  { id: "nasheed_afasy_adfat", name: "أنشودة أضفيت على الحسن العبقا - مشاري العفاسي", nameEn: "Adfayta Ala Al-Husn — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Adfet.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_ana_elabd", name: "أنشودة أنا العبد الذي كسب الذنوبا - مشاري العفاسي", nameEn: "Ana Al-Abd — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Ana_El_Abd.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_agheb", name: "أنشودة أغيب وذو اللطائف لا يغيب - مشاري العفاسي", nameEn: "Agheeb Wa Dhu Al-Lataif — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Agheb.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_aba_elanbiaa", name: "أنشودة أبا الأنبياء - مشاري العفاسي", nameEn: "Aba Al-Anbiya — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Aba_El_Anbiaa.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_arhm_elrohmaa", name: "أنشودة أرحم الرحماء - مشاري العفاسي", nameEn: "Arham Al-Ruhamaa — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Arhm_El_Rohmaa.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_adawk", name: "أنشودة أدعوك يا سيدي - مشاري العفاسي", nameEn: "Ad'ook Ya Sayyidi — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Adawk.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_anta_rhmany", name: "أنشودة أنت رحماني - مشاري العفاسي", nameEn: "Anta Rahmani — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Anta_Rhmany.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_aqbel", name: "أنشودة أقبل قمرك - مشاري العفاسي", nameEn: "Aqbal Qamaruk — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Aqbel.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_afwah_quran", name: "أنشودة أفواه القرآن - مشاري العفاسي", nameEn: "Afwah Al-Quran — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Afwah_El_Qouran.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_afasy_azan", name: "أنشودة الأذان - مشاري العفاسي", nameEn: "Al-Azan Nasheed — Mishary Alafasy", url: "https://archive.org/download/Anasheed_MsharyBnRashedAlafasy/Anshodet_El_Azan.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Mishary Alafasy", icon: "🌙", source: "Internet Archive" },
  { id: "nasheed_taweel_shawq", name: "أنشودة طويل الشوق - أحمد بو خاطر", nameEn: "Taweel Al-Shawq — Ahmed Bukhatir", url: "https://raw.githubusercontent.com/Vhora-Zaid/nasheed-audio-files/main/Taweel%20Al%20Shawq.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Ahmed Bukhatir", icon: "🌙", source: "Sakina" },
  { id: "nasheed_way_of_tears", name: "أنشودة سبيل الدموع - محمد المقيط", nameEn: "The Way of The Tears — Muhammad Al-Muqit", url: "https://raw.githubusercontent.com/Vhora-Zaid/nasheed-audio-files/main/The%20Way%20of%20The%20Tears.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Muhammad Al-Muqit", icon: "🌙", source: "Sakina" },
  { id: "nasheed_beauty_existence", name: "أنشودة جمال الوجود - محمد المقيط", nameEn: "The Beauty of Existence — Muhammad Al-Muqit", url: "https://raw.githubusercontent.com/Vhora-Zaid/nasheed-audio-files/main/The%20Beauty%20of%20Existence.mp3", genre: "أناشيد وابتهالات إسلامية", genreEn: "Islamic Nasheed · Muhammad Al-Muqit", icon: "🌙", source: "Sakina" },
  { id: "hisn_post_prayer", name: "الأذكار بعد السلام من الصلاة - حصن المسلم", nameEn: "Post-Prayer Adhkar — Hisn Al-Muslim", url: "https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_026.mp3", genre: "أذكار صوتية · حصن المسلم", genreEn: "Audio Adhkar · Hisn Al-Muslim", icon: "📿", source: "Hisn Al-Muslim" },
  { id: "hisn_istikhara", name: "دعاء صلاة الاستخارة - حصن المسلم", nameEn: "Istikhara Dua — Hisn Al-Muslim", url: "https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_027.mp3", genre: "أدعية مأثورة · حصن المسلم", genreEn: "Authentic Duas · Hisn Al-Muslim", icon: "🤲", source: "Hisn Al-Muslim" },
  { id: "hisn_qunoot_witr", name: "دعاء قنوت الوتر - حصن المسلم", nameEn: "Witr Qunoot Dua — Hisn Al-Muslim", url: "https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_033.mp3", genre: "أدعية مأثورة · حصن المسلم", genreEn: "Authentic Duas · Hisn Al-Muslim", icon: "🤲", source: "Hisn Al-Muslim" },
  { id: "hisn_hamm_huzn", name: "دعاء الهم والحزن والكرب - حصن المسلم", nameEn: "Dua for Anxiety and Distress — Hisn Al-Muslim", url: "https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_035.mp3", genre: "أدعية مأثورة · حصن المسلم", genreEn: "Authentic Duas · Hisn Al-Muslim", icon: "🤲", source: "Hisn Al-Muslim" },
];
const SURAH_NAMES = [
  "الفاتحة","البقرة","آل عمران","النساء","المائدة","الأنعام","الأعراف","الأنفال","التوبة","يونس",
  "هود","يوسف","الرعد","إبراهيم","الحجر","النحل","الإسراء","الكهف","مريم","طه",
  "الأنبياء","الحج","المؤمنون","النور","الفرقان","الشعراء","النمل","القصص","العنكبوت","الروم",
  "لقمان","السجدة","الأحزاب","سبأ","فاطر","يس","الصافات","ص","الزمر","غافر",
  "فصلت","الشورى","الزخرف","الدخان","الجاثية","الأحقاف","محمد","الفتح","الحجرات","ق",
  "الذاريات","الطور","النجم","القمر","الرحمن","الواقعة","الحديد","المجادلة","الحشر","الممتحنة",
  "الصف","الجمعة","المنافقون","التغابن","الطلاق","التحريم","الملك","القلم","الحاقة","المعارج",
  "نوح","الجن","المزمل","المدثر","القيامة","الإنسان","المرسلات","النبأ","النازعات","عبس",
  "التكوير","الانفطار","المطففين","الإنشقاق","البروج","الطارق","الأعلى","الغاشية","الفجر","البلد",
  "الشمس","الليل","الضحى","الشرح","التين","العلق","القدر","البينة","الزلزلة","العاديات",
  "القارعة","التكاثر","العصر","الهمزة","الفيل","قريش","الماعون","الكوثر","الكافرون","النصر",
  "المسد","الإخلاص","الفلق","الناس"
];

const STORAGE_KEY = "athany_islamic_data_v2";

const ADHKAR_AUDIO = {
  'أذكار الصباح': [
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_03.mp3',
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_028.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_05.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_07.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_22.mp3',
  ],
  'أذكار المساء': [
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_04.mp3',
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_028.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_06.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_08.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_21.mp3',
  ],
  'أذكار بعد الصلاة': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_026.mp3',
  ],
  'الأذكار بعد السلام من الصلاة': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_026.mp3',
  ],
  'أذكار النوم': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_029.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_11.mp3',
  ],
  'أذكار الاستيقاظ': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_002.mp3',
    'https://archive.org/download/adkar_up_by_ayoub-islam/athkar_23.mp3',
  ],
  'أذكار الاستيقاظ من النوم': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_002.mp3',
  ],
  'أدعية عند الكرب والضيق': [
    'https://www.hisnmuslim.com/audio/ar/ar_7esn_AlMoslem_by_Doors_035.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/063-_up_by_muslem.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/115-_up_by_muslem.mp3',
  ],
  'أدعية ليلة القدر': [
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/134-1433_up_by_muslem.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/021--_up_by_muslem.mp3',
  ],
  'أدعية شاملة مأثورة من القلب': [
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/015--_up_by_muslem.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/027-61434-_up_by_muslem.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/003--_up_by_muslem.mp3',
    'https://archive.org/download/Du3a_uP_bY_mUSLEm/119-_up_by_muslem.mp3',
  ],
};
var _adhkarAudio = null;
var _adhkarPlayToken = 0;

function resetAdhkarPlayButtons() {
  document.querySelectorAll(".adhkar-play-btn").forEach(function(b) { b.style.display = "inline-block"; });
  document.querySelectorAll(".adhkar-stop-btn").forEach(function(b) { b.style.display = "none"; });
}

function playAdhkarAudio(urlOrList, idx) {
  var list = Array.isArray(urlOrList) ? urlOrList : [urlOrList];
  var currentIdx = idx || 0;
  var url = list[currentIdx];
  if (!url) { resetAdhkarPlayButtons(); setDesktopPlaybackActive(); return; }
  try { var ac = S.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); S.audioCtx = ac; } catch(e) {}
  if (_adhkarAudio) { _adhkarAudio.pause(); _adhkarAudio = null; }
  var token = ++_adhkarPlayToken;
  var audio = new Audio();
  audio.src = SERVER + "/proxy?url=" + encodeURIComponent(url);
  audio.volume = 0.7;
  audio.addEventListener("ended", function() {
    if (token !== _adhkarPlayToken) return;
    _adhkarAudio = null;
    resetAdhkarPlayButtons();
    setDesktopPlaybackActive();
  });
  audio.play().then(function() {
    if (token !== _adhkarPlayToken) { audio.pause(); return; }
    setDesktopPlaybackActive();
  }).catch(function() {
    if (token !== _adhkarPlayToken) return;
    audio.src = url;
    audio.play().then(function() {
      if (token !== _adhkarPlayToken) { audio.pause(); return; }
      setDesktopPlaybackActive();
    }).catch(function() {
      if (token !== _adhkarPlayToken) return;
      if (currentIdx + 1 < list.length) {
        playAdhkarAudio(list, currentIdx + 1);
      } else {
        _adhkarAudio = null;
        resetAdhkarPlayButtons();
        setDesktopPlaybackActive();
      }
    });
  });
  _adhkarAudio = audio;
}

function stopAdhkarAudio() {
  _adhkarPlayToken++;
  if (_adhkarAudio) { _adhkarAudio.pause(); _adhkarAudio.src = ""; _adhkarAudio = null; }
  resetAdhkarPlayButtons();
  setDesktopPlaybackActive();
}

const EXTRA_DUAS = [
  { category: "أذكار الصباح", audio: true, array: [
    { text: "أصبحنا وأصبح الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، رب أسألك خير ما في هذا اليوم وخير ما بعده، وأعوذ بك من شر ما في هذا اليوم وشر ما بعده، رب أعوذ بك من الكسل وسوء الكبر، رب أعوذ بك من عذاب في النار وعذاب في القبر", count: 1 },
    { text: "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور", count: 1 },
    { text: "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي وأبوء بذنبي فاغفر لي فإنه لا يغفر الذنوب إلا أنت", count: 1 },
    { text: "اللهم إني أسألك العفو والعافية في الدنيا والآخرة، اللهم إني أسألك العفو والعافية في ديني ودنياي وأهلي ومالي", count: 1 },
    { text: "حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم", count: 7 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
    { text: "رضيت بالله رباً وبالإسلام ديناً وبمحمد صلى الله عليه وسلم نبياً", count: 3 },
    { text: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير", count: 10 },
    { text: "سبحان الله وبحمده", count: 100 },
    { text: "أستغفر الله وأتوب إليه", count: 100 },
  ]},
  { category: "أذكار المساء", array: [
    { text: "أمسينا وأمسى الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، رب أسألك خير ما في هذه الليلة وخير ما بعدها، وأعوذ بك من شر ما في هذه الليلة وشر ما بعدها، رب أعوذ بك من الكسل وسوء الكبر، رب أعوذ بك من عذاب في النار وعذاب في القبر", count: 1 },
    { text: "اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير", count: 1 },
    { text: "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي وأبوء بذنبي فاغفر لي فإنه لا يغفر الذنوب إلا أنت", count: 1 },
    { text: "اللهم إني أسألك العفو والعافية في الدنيا والآخرة، اللهم إني أسألك العفو والعافية في ديني ودنياي وأهلي ومالي", count: 1 },
    { text: "حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم", count: 7 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
    { text: "اللهم صل وسلم على نبينا محمد", count: 10 },
    { text: "أعوذ بكلمات الله التامات من شر ما خلق", count: 3 },
    { text: "سبحان الله وبحمده", count: 100 },
    { text: "أستغفر الله وأتوب إليه", count: 100 },
  ]},
  { category: "أذكار بعد الصلاة", array: [
    { text: "أستغفر الله (ثلاثاً)، اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام", count: 1 },
    { text: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، اللهم لا مانع لما أعطيت ولا معطي لما منعت ولا ينفع ذا الجد منك الجد", count: 1 },
    { text: "سبحان الله (33 مرة)، الحمد لله (33 مرة)، الله أكبر (33 مرة)، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير", count: 1 },
    { text: "اللهم أعني على ذكرك وشكرك وحسن عبادتك", count: 1 },
    { text: "قراءة آية الكرسي: الله لا إله إلا هو الحي القيوم...", count: 1 },
    { text: "قراءة الإخلاص والمعوذتين (قل هو الله أحد، قل أعوذ برب الفلق، قل أعوذ برب الناس)", count: 3 },
  ]},
  { category: "أذكار النوم", array: [
    { text: "باسمك اللهم أموت وأحيا", count: 1 },
    { text: "اللهم إني أسلمت نفسي إليك، ووجهت وجهي إليك، وفوضت أمري إليك، وألجأت ظهري إليك، رغبة ورهبة إليك، لا ملجأ ولا منجا منك إلا إليك، آمنت بكتابك الذي أنزلت وبنبيك الذي أرسلت", count: 1 },
    { text: "الحمد لله الذي أطعمنا وسقانا وكفانا وآوانا، فكم ممن لا كافي له ولا مؤوي", count: 1 },
    { text: "اللهم رب السموات السبع ورب الأرض ورب العرش العظيم، ربنا ورب كل شيء، فالق الحب والنوى، منزل التوراة والإنجيل والفرقان، أعوذ بك من شر كل شيء أنت آخذ بناصيته، اللهم أنت الأول فليس قبلك شيء، وأنت الآخر فليس بعدك شيء، وأنت الظاهر فليس فوقك شيء، وأنت الباطن فليس دونك شيء، اقض عنا الدين وأغننا من الفقر", count: 1 },
    { text: "بسم الله وضعت جنبي، اللهم اغفر لي ذنبي، وأخسئ شيطاني، وفك رهاني، واجعلني في الندي الأعلى", count: 1 },
    { text: "آية الكرسي: الله لا إله إلا هو الحي القيوم (آية 255 من سورة البقرة)", count: 1 },
    { text: "قراءة سورة الإخلاص والمعوذتين ثلاث مرات", count: 3 },
    { text: "سبحان الله (33)، الحمد لله (33)، الله أكبر (34)", count: 1 },
  ]},
  { category: "أذكار الاستيقاظ", array: [
    { text: "الحمد لله الذي أحيانا بعد ما أماتنا وإليه النشور", count: 1 },
    { text: "الحمد لله الذي عافاني في جسدي ورد علي روحي وأذن لي بذكره", count: 1 },
    { text: "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير", count: 1 },
    { text: "سبحان الله وبحمده", count: 1 },
    { text: "أستغفر الله، لا إله إلا الله، اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام", count: 1 },
  ]},
  { category: "أدعية متنوعة من القرآن والسنة", array: [
    { text: "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار", count: 1 },
    { text: "ربنا لا تزغ قلوبنا بعد إذ هديتنا وهب لنا من لدنك رحمة إنك أنت الوهاب", count: 1 },
    { text: "ربنا اغفر لنا ذنوبنا وإسرافنا في أمرنا وثبت أقدامنا وانصرنا على القوم الكافرين", count: 1 },
    { text: "ربنا هب لنا من أزواجنا وذرياتنا قرة أعين واجعلنا للمتقين إماما", count: 1 },
    { text: "رَبِّ زِدْنِي عِلْماً", count: 1 },
    { text: "رَبِّ لَا تَذَرْنِي فَرْداً وَأَنْتَ خَيْرُ الْوَارِثِينَ", count: 1 },
    { text: "رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيراً", count: 1 },
    { text: "ربَّنَا لَا تُؤَاخِذْنَا إِنْ نَسِينَا أَوْ أَخْطَأْنَا", count: 1 },
    { text: "ربنا لا تحمل علينا إصراً كما حملته على الذين من قبلنا", count: 1 },
    { text: "ربنا ولا تحملنا ما لا طاقة لنا به واعف عنا واغفر لنا وارحمنا أنت مولانا فانصرنا على القوم الكافرين", count: 1 },
    { text: "ربِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي رَبَّنَا وَتَقَبَّلْ دُعَاءِ", count: 1 },
    { text: "رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ", count: 1 },
    { text: "رَبَّنَا عَلَيْكَ تَوَكَّلْنَا وَإِلَيْكَ أَنَبْنَا وَإِلَيْكَ الْمَصِيرُ", count: 1 },
  ]},
  { category: "أدعية الرزق والفرج", array: [
    { text: "اللهم اكفني بحلالك عن حرامك وأغنني بفضلك عمن سواك", count: 1 },
    { text: "اللهم رب السماوات السبع ورب العرش العظيم ربنا ورب كل شيء، أنت الظاهر فليس فوقك شيء وأنت الباطن فليس دونك شيء، منزل التوراة والإنجيل والفرقان، فالق الحب والنوى، أعوذ بك من شر كل شيء أنت آخذ بناصيته، اللهم أنت الأول فليس قبلك شيء وأنت الآخر فليس بعدك شيء، اقض عنا الدين وأغننا من الفقر", count: 1 },
    { text: "اللهم إني أعوذ بك من الهم والحزن وأعوذ بك من العجز والكسل وأعوذ بك من الجبن والبخل وأعوذ بك من غلبة الدين وقهر الرجال", count: 1 },
    { text: "اللهم إني أسألك وأتوجه إليك بنبيك محمد نبي الرحمة، يا محمد إني توجهت بك إلى ربي في حاجتي هذه لتقضى، اللهم فشفعه في وشفعني في نفسه", count: 1 },
    { text: "لا إله إلا الله الحليم الكريم، سبحان الله رب العرش العظيم، الحمد لله رب العالمين، أسألك موجبات رحمتك وعزائم مغفرتك والغنيمة من كل بر والسلامة من كل إثم، لا تدع لي ذنباً إلا غفرته ولا هماً إلا فرجته ولا حاجة هي لك رضا إلا قضيتها يا أرحم الراحمين", count: 1 },
    { text: "اللهم إن كان رزقي في السماء فأنزله، وإن كان في الأرض فأخرجه، وإن كان بعيداً فقربه، وإن كان قريباً فيسره، وإن كان قليلاً فكثره، وإن كان كثيراً فبارك لي فيه", count: 1 },
    { text: "اللهم رب السموات ورب الأرض ورب كل شيء، فالق الحب والنوى، منزل التوراة والإنجيل والفرقان، أعوذ بك من شر كل شيء أنت آخذ بناصيته، اللهم أنت الأول فليس قبلك شيء، وأنت الآخر فليس بعدك شيء، اقض عنا الدين وأغننا من الفقر", count: 1 },
    { text: "اللهم إني أستغفرك لكل ذنب يمنع الرزق ويحجب الدعاء ويكشف البلاء", count: 3 },
  ]},
  { category: "الشفاء والعافية", array: [
    { text: "اللهم رب الناس، مذهب البأس، اشف أنت الشافي، لا شفاء إلا شفاؤك، شفاءً لا يغادر سقماً", count: 3 },
    { text: "بسم الله (ثلاثاً) أعوذ بالله وقدرته من شر ما أجد وأحاذر (سبعاً)", count: 1 },
    { text: "أعوذ بالله السميع العليم من الشيطان الرجيم من همزه ونفخه ونفثه", count: 3 },
    { text: "اللهم عافني في بدني، اللهم عافني في سمعي، اللهم عافني في بصري، لا إله إلا أنت", count: 3 },
    { text: "اللهم إني أسألك العفو والعافية في الدنيا والآخرة", count: 1 },
    { text: "اللهم إني أعوذ بك من البرص والجنون والجذام ومن سيئ الأسقام", count: 1 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
  ]},
  { category: "دعاء قضاء الدين وتفريج الهم", array: [
    { text: "اللهم إني أعوذ بك من الهم والحزن، وأعوذ بك من العجز والكسل، وأعوذ بك من الجبن والبخل، وأعوذ بك من غلبة الدين وقهر الرجال", count: 1 },
    { text: "اللهم اكتب لي بكل هم فرجاً، وبكل ضيق مخرجاً، وبكل بلاء عافية", count: 1 },
    { text: "لا إله إلا الله العظيم الحليم، لا إله إلا الله رب العرش العظيم، لا إله إلا الله رب السموات ورب الأرض ورب العرش الكريم", count: 1 },
    { text: "اللهم رحمتك أرجو فلا تكلني إلى نفسي طرفة عين، وأصلح لي شأني كله، لا إله إلا أنت", count: 1 },
    { text: "يا حي يا قيوم برحمتك أستغيث، أصلح لي شأني كله ولا تكلني إلى نفسي طرفة عين", count: 1 },
    { text: "اللهم اقض عنا الدين وأغننا من الفقر، رب إني لما أنزلت إلي من خير فقير", count: 1 },
  ]},
  { category: "أدعية السفر", array: [
    { text: "الله أكبر، الله أكبر، الله أكبر، سبحان الذي سخر لنا هذا وما كنا له مقرنين وإنا إلى ربنا لمنقلبون، اللهم إنا نسألك في سفرنا هذا البر والتقوى، ومن العمل ما ترضى، اللهم هون علينا سفرنا هذا واطو عنا بعده، اللهم أنت الصاحب في السفر والخليفة في الأهل، اللهم إني أعوذ بك من وعثاء السفر وكآبة المنظر وسوء المنقلب في المال والأهل", count: 1 },
    { text: "اللهم أنت الصاحب في السفر والخليفة في الأهل", count: 1 },
    { text: "آيبون، تائبون، عابدون، لربنا حامدون (عودة من السفر)", count: 1 },
    { text: "اللهم إنا نعوذ بك من وعثاء السفر وكآبة المنظر وسوء المنقلب في المال والأهل", count: 1 },
  ]},
  { category: "أدعية الحفظ والتحصين", array: [
    { text: "أعوذ بكلمات الله التامات من شر ما خلق", count: 3 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
    { text: "اللهم إني أعوذ بك من زوال نعمتك وتحول عافيتك وفجاءة نقمتك وجميع سخطك", count: 1 },
    { text: "اللهم إني أعوذ بك من الجبن، وأعوذ بك من البخل، وأعوذ بك من أن أرد إلى أرذل العمر، وأعوذ بك من فتنة الدنيا وعذاب القبر", count: 1 },
    { text: "اللهم إني أعوذ بك من علم لا ينفع، وقلب لا يخشع، ودعاء لا يسمع، ونفس لا تشبع", count: 1 },
    { text: "اللهم إني أعوذ بك من شر سمعي، ومن شر بصري، ومن شر لساني، ومن شر قلبي، ومن شر منيي", count: 1 },
    { text: "اللهم حصنت نفسي وأهلي ومالي وأولادي بكلمات الله التامة من كل شيطان وهامة ومن كل عين لامة", count: 1 },
  ]},
  { category: "دعاء للميت والرحمة", array: [
    { text: "اللهم اغفر له وارحمه وعافه واعف عنه، وأكرم نزله ووسع مدخله، واغسله بالماء والثلج والبرد، ونقه من الخطايا كما ينقى الثوب الأبيض من الدنس، وأبدله داراً خيراً من داره، وأهلاً خيراً من أهله، وزوجاً خيراً من زوجه، وأدخله الجنة، وأعذه من عذاب القبر وعذاب النار", count: 1 },
    { text: "اللهم إنا نتوسل بك إليك ونقسم بك عليك أن ترحمه وتعفو عنه وتكرم نزله", count: 1 },
    { text: "اللهم اجعل قبره روضة من رياض الجنة ولا تجعله حفرة من حفر النار", count: 1 },
    { text: "اللهم ثبته بالقول الثابت في الحياة الدنيا وفي الآخرة", count: 1 },
    { text: "اللهم اغفر لحينا وميتنا، وصغيرنا وكبيرنا، وذكرنا وأنثانا، وشاهدنا وغائبنا", count: 1 },
    { text: "اللهم من أحييته منا فأحيه على الإسلام، ومن توفيته منا فتوفه على الإيمان", count: 1 },
    { text: "اللهم آنس وحشته ووسع قبره ونور له فيه", count: 1 },
  ]},
  { category: "أذكار المنزل والطعام", array: [
    { text: "اللهم إني أعوذ بك من الخبث والخبائث (عند دخول الخلاء)", count: 1 },
    { text: "غفرانك (عند الخروج من الخلاء)", count: 1 },
    { text: "بسم الله (عند دخول المنزل)، اللهم إني أسألك خير المولج وخير المخرج، بسم الله ولجنا وبسم الله خرجنا وعلى الله ربنا توكلنا", count: 1 },
    { text: "بسم الله الرحمن الرحيم (عند الطعام)، اللهم بارك لنا فيما رزقتنا وقنا عذاب النار", count: 1 },
    { text: "الحمد لله الذي أطعمنا وسقانا وجعلنا مسلمين (عند الانتهاء من الطعام)", count: 1 },
    { text: "بسم الله أوله وآخره (عند نسيان التسمية)", count: 1 },
    { text: "اللهم بارك لنا فيه وزدنا منه (عند شرب اللبن)", count: 1 },
    { text: "الحمد لله الذي كفاني وآواني، الحمد لله الذي أطعمني وسقاني، الحمد لله الذي منَّ علي فأفضل", count: 1 },
  ]},
  { category: "أذكار المسجد والطهارة", array: [
    { text: "اللهم افتح لي أبواب رحمتك (عند دخول المسجد)", count: 1 },
    { text: "اللهم إني أسألك من فضلك (عند الخروج من المسجد)", count: 1 },
    { text: "اللهم اجعل في قلبي نوراً، وفي لساني نوراً، واجعل في سمعي نوراً، وفي بصري نوراً، واجعل من خلفي نوراً، ومن أمامي نوراً، واجعل من فوقي نوراً ومن تحتي نوراً، اللهم أعطني نوراً", count: 1 },
    { text: "بسم الله، اللهم إني أعوذ بك من الخبث والخبائث (عند دخول الخلاء)", count: 1 },
    { text: "اللهم اجعلني من التوابين واجعلني من المتطهرين (عند الفراغ من الوضوء)", count: 1 },
  ]},
  // ─── أدعية مأثورة إضافية شاملة ───
  { category: "دعاء سيد الاستغفار", array: [
    { text: "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي وأبوء بذنبي فاغفر لي فإنه لا يغفر الذنوب إلا أنت — ومن قالها من النهار موقناً بها فمات من يومه قبل أن يمسي فهو من أهل الجنة، ومن قالها من الليل وهو موقن بها فمات قبل أن يصبح فهو من أهل الجنة، رواه البخاري", count: 1 },
  ]},
  { category: "أدعية النبي ﷺ الجامعة", array: [
    { text: "اللهم إني أسألك موجبات رحمتك وعزائم مغفرتك والغنيمة من كل بر والسلامة من كل إثم لا تدع لي ذنباً إلا غفرته ولا هماً إلا فرجته ولا حاجة هي لك رضا إلا قضيتها يا أرحم الراحمين", count: 1 },
    { text: "اللهم إني أعوذ بك من الهم والحزن، وأعوذ بك من العجز والكسل، وأعوذ بك من الجبن والبخل، وأعوذ بك من غلبة الدين وقهر الرجال، رواه أبو داود والنسائي", count: 1 },
    { text: "اللهم إني أعوذ بك من العجز والكسل، والجبن والبخل، والهرم وعذاب القبر، اللهم آت نفسي تقواها وزكها أنت خير من زكاها، أنت وليها ومولاها، اللهم إني أعوذ بك من علم لا ينفع، وقلب لا يخشع، ونفس لا تشبع، ودعوة لا يُستجاب لها، رواه مسلم", count: 1 },
    { text: "اللهم إني أعوذ بك من فتنة النار وفتنة القبر وفتنة المسيح الدجال وفتنة المأثم والمغرم، اللهم اغسل خطاياي بماء الثلج والبرد، ونق قلبي من الخطايا كما نقيت الثوب الأبيض من الدنس، وباعد بيني وبين خطاياي كما باعدت بين المشرق والمغرب، رواه البخاري ومسلم", count: 1 },
    { text: "اللهم إني أسألك من خير ما سألك منه نبيك محمد ﷺ وأعوذ بك من شر ما استعاذ به نبيك محمد ﷺ، اللهم إني أسألك الجنة وما قرب إليها من قول أو عمل وأعوذ بك من النار وما قرب إليها من قول أو عمل، رواه ابن ماجه", count: 1 },
    { text: "يا حي يا قيوم برحمتك أستغيث، أصلح لي شأني كله، ولا تكلني إلى نفسي طرفة عين، رواه النسائي في الكبرى والحاكم", count: 1 },
    { text: "لا إله إلا الله العظيم الحليم، لا إله إلا الله رب العرش العظيم، لا إله إلا الله رب السموات ورب الأرض ورب العرش الكريم، رواه البخاري ومسلم", count: 1 },
    { text: "اللهم لا مانع لما أعطيت ولا معطي لما منعت ولا ينفع ذا الجد منك الجد", count: 1 },
    { text: "رب اغفر لي خطيئتي وجهلي وإسرافي في أمري وما أنت أعلم به مني، اللهم اغفر لي جدي وهزلي وخطئي وعمدي وكل ذلك عندي، اللهم اغفر لي ما قدمت وما أخرت وما أسررت وما أعلنت وما أنت أعلم به مني، أنت المقدم وأنت المؤخر وأنت على كل شيء قدير، متفق عليه", count: 1 },
    { text: "اللهم عافني في بدني، اللهم عافني في سمعي، اللهم عافني في بصري، لا إله إلا أنت، اللهم إني أعوذ بك من الكفر، والفقر، وأعوذ بك من عذاب القبر، لا إله إلا أنت، رواه أبو داود", count: 3 },
    { text: "اللهم اكفني بحلالك عن حرامك وأغنني بفضلك عمن سواك، رواه الترمذي", count: 1 },
    { text: "اللهم إني أسألك حبّك، وحبّ من يحبّك، والعمل الذي يبلغني حبّك، اللهم اجعل حبّك أحب إلي من نفسي وأهلي ومن الماء البارد، رواه الترمذي", count: 1 },
    { text: "اللهم إني أعوذ بك من شر ما عملت ومن شر ما لم أعمل، رواه مسلم", count: 1 },
  ]},
  { category: "أدعية الأنبياء في القرآن", array: [
    { text: "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار (سورة البقرة: 201)، قال أنس: كان أكثر دعاء النبي ﷺ", count: 1 },
    { text: "رب لا تذرني فرداً وأنت خير الوارثين (سورة الأنبياء: 89) - دعاء زكريا عليه السلام", count: 1 },
    { text: "وقل رب زدني علماً (سورة طه: 114)", count: 1 },
    { text: "رب ارحمهما كما ربياني صغيراً (سورة الإسراء: 24) - دعاء الولد لوالديه", count: 1 },
    { text: "ربنا لا تؤاخذنا إن نسينا أو أخطأنا (سورة البقرة: 286) - خواتيم سورة البقرة", count: 1 },
    { text: "ربنا لا تزغ قلوبنا بعد إذ هديتنا وهب لنا من لدنك رحمة إنك أنت الوهاب (سورة آل عمران: 8)", count: 1 },
    { text: "ربنا اغفر لنا ذنوبنا وإسرافنا في أمرنا وثبت أقدامنا وانصرنا على القوم الكافرين (سورة آل عمران: 147)", count: 1 },
    { text: "ربنا هب لنا من أزواجنا وذرياتنا قرة أعين واجعلنا للمتقين إماما (سورة الفرقان: 74)", count: 1 },
    { text: "رب اجعلني مقيم الصلاة ومن ذريتي ربنا وتقبل دعاء (سورة إبراهيم: 40) - دعاء إبراهيم عليه السلام", count: 1 },
    { text: "ربنا لا تحملنا ما لا طاقة لنا به واعف عنا واغفر لنا وارحمنا أنت مولانا فانصرنا على القوم الكافرين (سورة البقرة: 286)", count: 1 },
    { text: "لا إله إلا أنت سبحانك إني كنت من الظالمين (سورة الأنبياء: 87) - دعاء ذي النون (يونس عليه السلام)", count: 1 },
    { text: "رب إني ظلمت نفسي فاغفر لي (سورة القصص: 16) - دعاء موسى عليه السلام", count: 1 },
    { text: "ربنا افتح بيننا وبين قومنا بالحق وأنت خير الفاتحين (سورة الأعراف: 89) - دعاء شعيب عليه السلام", count: 1 },
  ]},
  { category: "أدعية الاستخارة", array: [
    { text: "اللهم إني أستخيرك بعلمك، وأستقدرك بقدرتك، وأسألك من فضلك العظيم، فإنك تقدر ولا أقدر، وتعلم ولا أعلم، وأنت علام الغيوب، اللهم إن كنت تعلم أن هذا الأمر خير لي في ديني ومعاشي وعاقبة أمري — أو قال: عاجل أمري وآجله — فاقدره لي ويسره لي ثم بارك لي فيه، وإن كنت تعلم أن هذا الأمر شر لي في ديني ومعاشي وعاقبة أمري — أو قال: عاجل أمري وآجله — فاصرفه عني واصرفني عنه واقدر لي الخير حيث كان ثم أرضني به، رواه البخاري", count: 1 },
  ]},
  { category: "أدعية الهم والحزن والكرب", array: [
    { text: "اللهم إني أعوذ بك من الهم والحزن، وأعوذ بك من العجز والكسل، وأعوذ بك من الجبن والبخل، وأعوذ بك من غلبة الدين وقهر الرجال", count: 1 },
    { text: "اللهم لا سهل إلا ما جعلته سهلاً وأنت تجعل الحزن إذا شئت سهلاً", count: 1 },
    { text: "لا إله إلا الله العظيم الحليم، لا إله إلا الله رب العرش العظيم، لا إله إلا الله رب السماوات ورب الأرض ورب العرش الكريم، متفق عليه", count: 1 },
    { text: "اللهم إني أعوذ بك من الهم والحزن والعجز والكسل والبخل والهرم وعذاب القبر، رواه البخاري ومسلم", count: 1 },
    { text: "حسبنا الله ونعم الوكيل، لا إله إلا أنت سبحانك إني كنت من الظالمين", count: 1 },
    { text: "اللهم إني أعوذ بك من شر نفسي ومن شر كل دابة أنت آخذ بناصيتها إن ربي على صراط مستقيم، رواه مسلم", count: 1 },
    { text: "لا حول ولا قوة إلا بالله، كنز من كنوز الجنة، رواه البخاري ومسلم", count: 10 },
  ]},
  { category: "أدعية لتيسير الأمور", array: [
    { text: "اللهم لا سهل إلا ما جعلته سهلاً وأنت تجعل الحزن إذا شئت سهلاً", count: 1 },
    { text: "اللهم إن كنت تعلم أن هذا الأمر خير لي في ديني ودنياي وآخرتي وعاجل أمري وآجله فاقدره لي ويسّره لي ثم بارك لي فيه", count: 1 },
    { text: "اللهم يسّر ولا تعسّر، اللهم تمّم بالخير، اللهم بارك لنا فيما قدرت لنا، اللهم لا تكلنا إلى أنفسنا طرفة عين ولا قليل من ذلك", count: 1 },
    { text: "اللهم إني أعوذ بك من العجز والكسل والبخل والهرم وعذاب القبر، اللهم آت نفسي تقواها وزكها أنت خير من زكاها، أنت وليها ومولاها", count: 1 },
  ]},
  { category: "أدعية طلب العلم", array: [
    { text: "رب زدني علماً (سورة طه: 114)", count: 1 },
    { text: "اللهم افتح علي أبواب رحمتك وانشر علي خزائن علمك بالرحمة يا أرحم الراحمين", count: 1 },
    { text: "اللهم إني أسألك فهم النبيين وحفظ المرسلين والملائكة المقربين", count: 1 },
    { text: "اللهم انفعني بما علمتني، وعلمني ما ينفعني، وزدني علماً، رواه ابن ماجه", count: 1 },
    { text: "اللهم إني أسألك علماً نافعاً ورزقاً طيباً وعملاً متقبلاً", count: 1 },
  ]},
  { category: "أدعية الزواج والذرية", array: [
    { text: "ربنا هب لنا من أزواجنا وذرياتنا قرة أعين واجعلنا للمتقين إماما (سورة الفرقان: 74)", count: 1 },
    { text: "رب لا تذرني فرداً وأنت خير الوارثين (سورة الأنبياء: 89) - دعاء زكريا عليه السلام", count: 1 },
    { text: "رب اجعلني مقيم الصلاة ومن ذريتي ربنا وتقبل دعاء (سورة إبراهيم: 40)", count: 1 },
    { text: "اللهم ارزقني ولداً صالحاً تقر به عيني واجعله إماماً صالحاً مصلحاً", count: 1 },
    { text: "اللهم احفظ أولادي واحفظهم لي واحفظني بهم، اللهم اجعلهم بارّين صالحين عاقلين فاضلين حافظين لكتابك وسنة نبيك ﷺ", count: 1 },
  ]},
  { category: "أدعية الاستعاذة", array: [
    { text: "أعوذ بكلمات الله التامات من شر ما خلق، رواه مسلم", count: 3 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم، رواه أبو داود والترمذي", count: 3 },
    { text: "أعوذ بكلمات الله التامات من غضبه وعقابه وشر عباده ومن همزات الشياطين وأن يحضرون، رواه أبو داود والترمذي", count: 1 },
    { text: "اللهم إني أعوذ بك من شر سمعي ومن شر بصري ومن شر لساني ومن شر قلبي ومن شر منيي، رواه أبو داود والترمذي والنسائي", count: 1 },
    { text: "اللهم إني أعوذ بك من الكسل وسوء الكبر، اللهم إني أعوذ بك من عذاب في النار وعذاب في القبر، رواه البخاري ومسلم", count: 1 },
    { text: "اللهم إني أعوذ بوجهك الكريم وعزائم سلطانك القديم من الشيطان الرجيم، اللهم إني أعوذ بكلمات الله التامات من شر ما نزل، رواه النسائي", count: 1 },
    { text: "اللهم احفظني بعينك التي لا تنام واكنفني برحمتك التي وسعت كل شيء، رواه الحاكم", count: 1 },
    { text: "أعيذك بكلمات الله التامة من كل شيطان وهامة ومن كل عين لامة، رواه البخاري", count: 1 },
  ]},
  { category: "أدعية عند الكرب والضيق", array: [
    { text: "لا إله إلا الله العظيم الحليم، لا إله إلا الله رب العرش العظيم، لا إله إلا الله رب السموات ورب الأرض ورب العرش الكريم، سبحان الله وبحمده، الحمد لله ولا إله إلا الله والله أكبر ولا حول ولا قوة إلا بالله العلي العظيم", count: 1 },
    { text: "اللهم رحمتك أرجو فلا تكلني إلى نفسي طرفة عين وأصلح لي شأني كله لا إله إلا أنت", count: 1 },
    { text: "حسبنا الله ونعم الوكيل، اللهم إني أعوذ بك من الهم والحزن والعجز والكسل والبخل والهرم وعذاب القبر", count: 1 },
    { text: "اللهم إني أعوذ بك من وعثاء السفر وكآبة المنظر وسوء المنقلب في المال والأهل", count: 1 },
    { text: "اللهم اصرف عني بلاء الدنيا بلاء الآخرة، اللهم اصرف عني شر كل دابة أنت آخذ بناصيتها إن ربي على صراط مستقيم", count: 1 },
    { text: "يا حي يا قيوم برحمتك أستغيث، اللهم لا تكلني إلى نفسي طرفة عين ولا قليل من ذلك، أصلح لي شأني كله لا إله إلا أنت", count: 1 },
    { text: "اللهم اشفني لا شفاء إلا شفاؤك شفاء لا يغادر سقماً، اللهم اغسلني بالماء والثلج والبرد، ونق قلبي من الخطايا كما نقيت الثوب الأبيض من الدنس", count: 1 },
  ]},
  { category: "أدعية الصيام", array: [
    { text: "اللهم إني صائم ومعي ما فطرتني فافطرني به مع الصائمين، اللهم تقبل مني إنك أنت السميع العليم", count: 1 },
    { text: "ذُهب الظمأ وابتلت العروق وثبت الأجر إن شاء الله (عند الإفطار)", count: 1 },
    { text: "اللهم إني صائم عليك فافطرني برحمتك التي وسعت كل شيء", count: 1 },
  ]},
  { category: "أدعية ليلة القدر", array: [
    { text: "اللهم إنك عفو تحب العفو فاعف عني (قالت عائشة: اقرأني هذه الدعاء في ليلة القدر)", count: 1 },
    { text: "اللهم إني أعوذ بركتك من ضرك ومن نقمتك ومن شر عبادك ومن همزات الشياطين، رواه مسلم", count: 1 },
    { text: "اللهم اجعلها لي خيراً مما أظن واحفظني مما لا أظن", count: 1 },
  ]},
  { category: "أدعية شاملة مأثورة من القلب", array: [
    { text: "اللهم إني أسألك، يا من لا تراه العيون، ولا تخالطه الظنون، ولا يصفه الواصفون، ولا تغيره الحوادث ولا الدهور، يعلم مثاقيل الجبال، ومكاييل البحار، وعدد قطر الأمطار، وعدد ورق الأشجار، وعدد ما يظلم عليه الليل ويشرق النهار، ولا تواري منه سماء سماء، ولا أرض أرضاً، لا جبل إلا يعلم ما في وعره، ولا بحر إلا يعلم ما في قعره. اللهم إني أسألك أن تجعل خير عملي خواتيمه، وخير أيامي يوم ألقاك فيه، إنك على كل شيء قدير.", count: 1 },
    { text: "اللهم من عاداني فعاده، ومن كادني فكده، ومن بغى علي بهلكة فأهلكه، ومن نصب لي فخذه، وأطفئ عني نار من شبب لي ناره، واكفني هم من أدخل علي همه، وأدخلني في درعك الحصينة، واسترني بسترك الواقي، يا من كفاني كل شيء اكفني ما أهمني من أمر الدنيا والآخرة، وصدق قولي وفعلي بالتحقيق، يا شفيق، يا رفيق، فرج عني الضيق، ولا تحملني ما لا أطيق، أنت إلهي الحق الحقيق، يا مشرف البرهان ويا قوي الأركان، يا من رحمته في كل مكان وفي هذا المكان، ويا من لا يخلو منه مكان، احرسني بعينك التي لا تنام، واكنفني في كنفك الذي لا يرام، اللهم إنه قد تيقن قلبي أن لا إله إلا أنت، إني لا أهلك وأنت معي، يا رجائي فارحمني بقدرتك علي، يا عظيم يرجى كل عظيم، يا عليم، يا حليم، أنت بحاجتي عليم وعلى خلاصي قدير وهو عليك يسير، فامنن علي بقضائها، يا أكرم الأكرمين، ويا جواد الأجودين، ويا أسرع الحاسبين، يا رب العالمين، ارحمني وارحم جميع المذنبين من أمة محمد ﷺ، إنك على كل شيء قدير.", count: 1 },
    { text: "اللهم استجب لنا كما استجبت لهم برحمتك، وعجل علينا بفرج عاجل منك بجودك وكرمك وارتفاعك في علو سمائك، يا أرحم الراحمين، إنك على ما تشاء قدير، وصلى الله على محمد خاتم النبيين وعلى آله أجمعين.", count: 1 },
    { text: "يا من لا تراه العيون ولا تخالطه الظنون، ولا يصفه الواصفون، يا من لا تواري منه سماء سماء، ولا أرض أرضاً، ولا بحر ما في قعره، ولا جبل ما في وعره، يا من يعلم مثاقيل الجبال، ومكاييل البحار، وعدد قطر الأمطار، وعدد ورق الأشجار، وعدد ما أظلم عليه الليل وأشرق عليه النهار، اجعل خير أيامنا يوم نلقاك، وخير أعمالنا خواتيمها يا رب العالمين.", count: 1 },
    { text: "اللهم إني أسألك بقدرتك التي وسعت كل شيء، وبرحمتك التي وسعت كل شيء، يا من بيده ملكوت كل شيء، يا من يحيي ويميت، يا من لا يعجزه شيء في الأرض ولا في السماء، اللهم إني فقير إليك، لا تكلني إلى نفسي طرفة عين، وأصلح لي شأني كله، لا إله إلا أنت.", count: 1 },
    { text: "اللهم اجعل في قلبي نوراً، ونوراً في قبري، ونوراً بين يدي، ونوراً من خلفي، ونوراً عن يميني، ونوراً عن شمالي، ونوراً من فوقي، ونوراً من تحتي، اللهم أعطني نوراً واجعل لي نوراً، سبحان الله والحمد لله ولا إله إلا الله والله أكبر ولا حول ولا قوة إلا بالله العلي العظيم، رواه ابن السني", count: 1 },
    { text: "اللهم إني أعوذ بك من الهم والحزن والعجز والكسل والبخل والهرم وعذاب القبر، اللهم آت نفسي تقواها وزكها أنت خير من زكاه، أنت وليها ومولاها، اللهم إني أعوذ بك من علم لا ينفع، وقلب لا يخشع، ودعاء لا يسمع، ونفس لا تشبع، رواه مسلم", count: 1 },
    { text: "اللهم اغفر لي خطيئتي وجهلي وإسرافي في أمري كل ذلك عندي، اللهم اغفر لي جدي وهمي وخطئي وعمدي، كل ذلك عندي، اللهم اغفر لي ما قدّمت وما أخرت وما أسررت وما أعلنت، أنت المقدم وأنت المؤخر لا إله إلا أنت، رواه البخاري ومسلم", count: 1 },
    { text: "اللهم صل وسلم على نبينا محمد، اللهم إني أسألك من خير ما سألك منه نبيك محمد ﷺ وأعوذ بك من شر ما استعاذ به نبيك محمد ﷺ، اللهم إني أسألك الجنة وما قرب إليها من قول أو عمل وأعوذ بك من النار وما قرب إليها من قول أو عمل، رواه ابن ماجه", count: 1 },
    { text: "اللهم لا تدع لنا ذنباً إلا غفرته، ولا هماً إلا فرجته، ولا ديناً إلا قضيته، ولا مريضاً إلا شفيته، ولا مبتلىً إلا عافيته، ولا ضالاً إلا هديته، اللهم اشفِ مرضانا ومرضى المسلمين، وارحم موتانا وموتى المسلمين، اللهم اجعل قبورنا رياضاً من رياض الجنة ولا تجعلها حفر من حفر النار", count: 1 },
  ]},
];

const AZKAR_CACHE = { data: null, loaded: false };
function loadIslamicData() {
  return new Promise(function(resolve) {
    try {
      var cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        var parsed = JSON.parse(cached);
        if (!Array.isArray(parsed)) throw new Error("invalid cache");
        AZKAR_CACHE.data = parsed;
        AZKAR_CACHE.loaded = true;
        resolve(parsed); return;
      }
    } catch(e) {}
    fetch(AZKAR_API_URL)
      .then(function(r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); })
      .then(function(json) {
        if (!Array.isArray(json)) throw new Error("invalid data");
        var merged = json.concat(EXTRA_DUAS);
        AZKAR_CACHE.data = merged;
        AZKAR_CACHE.loaded = true;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(merged)); } catch(e) {}
        resolve(merged);
      })
      .catch(function() {
        // fallback: use extra duas only
        AZKAR_CACHE.data = EXTRA_DUAS;
        AZKAR_CACHE.loaded = true;
        resolve(EXTRA_DUAS);
      });
  });
}
function getIslamicData() {
  if (AZKAR_CACHE.data) return Promise.resolve(AZKAR_CACHE.data);
  return loadIslamicData();
}

const HIJRI_MONTHS = ["محرم","صفر","ربيع الأول","ربيع الآخر","جمادى الأولى","جمادى الآخرة","رجب","شعبان","رمضان","شوال","ذو القعدة","ذو الحجة"];
const HIJRI_EVENTS_FIXED = [
  { name: "رأس السنة الهجرية", month: 1, day: 1 },
  { name: "المولد النبوي", month: 3, day: 12 },
  { name: "ليلة الإسراء والمعراج", month: 7, day: 27 },
  { name: "بداية رمضان", month: 9, day: 1 },
  { name: "ليلة القدر", month: 9, day: 27 },
  { name: "عيد الفطر", month: 10, day: 1 },
  { name: "يوم عرفة", month: 12, day: 9 },
  { name: "عيد الأضحى", month: 12, day: 10 },
];

function hijriDate(date) {
  var g = date || new Date();
  var y = g.getFullYear(), m = g.getMonth() + 1, d = g.getDate();
  var mAdj = Math.trunc((m - 14) / 12);
  var jd = Math.trunc((1461 * (y + 4800 + mAdj)) / 4)
    + Math.trunc((367 * (m - 2 - 12 * mAdj)) / 12)
    - Math.trunc((3 * Math.trunc((y + 4900 + mAdj) / 100)) / 4)
    + d - 32075;
  var l = jd - 1948440 + 10632;
  var n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  var j = (Math.floor((10985 - l) / 5316)) * (Math.floor((50 * l) / 17719)) + (Math.floor(l / 5670)) * (Math.floor((43 * l) / 15238));
  l = l - (Math.floor((30 - j) / 15)) * (Math.floor((17719 * j) / 50)) - (Math.floor(j / 16)) * (Math.floor((15238 * j) / 43)) + 29;
  m = Math.floor((24 * l) / 709);
  d = l - Math.floor((709 * m) / 24);
  y = 30 * n + j - 30;
  return { year: y, month: m, day: d, monthName: HIJRI_MONTHS[m - 1] || "" };
}

let S = {
  location: "Riyadh", method: 4, iqamahMin: 15,
  customLat: 24.7136, customLng: 46.6753, customTZ: 3,
  glassMode: "glass-auto", digitStyle: "digit-classic", colorTheme: "theme-obsidian",
  digitAnimation: "animation-breathe", bgMode: "aurora", digitSize: 138,
  adhanSound: "makkah", tickSound: "chime",
  enableSeconds: true, use24h: false, speechPauseEnabled: false,
  filtersEnabled: true, filterPreset: "spiritual",
  times: [], nextIdx: -1, audioCtx: null,
};
let bgAnimId = null, vizAnimId = null;

let _activeGeo = { lat: 24.7136, lng: 46.6753, tz: 3, label: "الرياض", ianaTz: "" };
let _tomorrowFajr = null;
let _yesterdayIsha = null;
let _lastFetchDay = "";
let _initialSeedDone = false;
let _fetchingTimes = false;

function cleanTime(raw) { if (!raw) return "00:00"; const m = raw.match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, "0") + ":" + m[2] : "00:00"; }
function toMin(ts) { const [h, m] = cleanTime(ts).split(":").map(Number); return h * 60 + m; }
function getEffectiveTzHours() {
  if (_activeGeo && _activeGeo.ianaTz && typeof Intl !== "undefined" && Intl.DateTimeFormat) {
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: _activeGeo.ianaTz, timeZoneName: "shortOffset" }).formatToParts(now);
      const tzPart = parts.find(function(p) { return p.type === "timeZoneName"; });
      const m = tzPart && tzPart.value.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
      if (m) {
        const sign = m[1] === "-" ? -1 : 1;
        return sign * (parseInt(m[2], 10) + (parseInt(m[3] || "0", 10) / 60));
      }
      if (tzPart && tzPart.value === "GMT") return 0;
    } catch (e) {}
  }
  return (_activeGeo && Number.isFinite(_activeGeo.tz)) ? _activeGeo.tz : (-(new Date().getTimezoneOffset()) / 60);
}
function makeDate(ts, dayOffset) {
  const [h, m] = cleanTime(ts).split(":").map(Number);
  const tzH = getEffectiveTzHours();
  const offsetMs = tzH * 3600000;
  const cityNow = new Date(Date.now() + offsetMs);
  const y = cityNow.getUTCFullYear();
  const mo = cityNow.getUTCMonth();
  const da = cityNow.getUTCDate() + (dayOffset || 0);
  return new Date(Date.UTC(y, mo, da, h, m, 0, 0) - offsetMs);
}
function fmt12(ts) { if (S.use24h) return cleanTime(ts); const [h, m] = cleanTime(ts).split(":").map(Number); return (h > 12 ? h - 12 : (h === 0 ? 12 : h)) + ":" + String(m).padStart(2, "0") + " " + (h >= 12 ? "م" : "ص"); }
function fmtSec(sec) { return String(Math.floor(sec / 3600)).padStart(2, "0") + ":" + String(Math.floor((sec % 3600) / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0"); }
function todayKey() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function loadTrackerData() { try { var d = localStorage.getItem("prayerTracker"); if (d) S.tracker = JSON.parse(d); } catch(e) {} }
function toArabicNum(n) { return String(n).split("").map(d => "٠١٢٣٤٥٦٧٨٩"[parseInt(d)]).join(""); }

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem("prayerAppSettings"));
    if (s) Object.keys(s).forEach(k => { if (k in S) S[k] = s[k]; });
  } catch {}
  // ترحيل خيارات النسخ السابقة إلى ملفات الأذان المحلية الجديدة.
  const legacyAdhanSounds = { madinah: "alafasy", cairo: "refaat", dukhain: "qatami" };
  if (legacyAdhanSounds[S.adhanSound]) {
    S.adhanSound = legacyAdhanSounds[S.adhanSound];
    saveSettings();
  }
  // المظهر (3.9.5): «تلقائي» يتبع إعداد النظام نهاري/ليلي. يُفعَّل مرة واحدة للمستخدمين الحاليين،
  // ثم يبقى اختيار المستخدم اليدوي (مضيء/مظلم) محفوظاً.
  if (!["glass-auto", "glass-dark", "glass-light"].includes(S.glassMode)) S.glassMode = "glass-auto";
  try {
    if (!localStorage.getItem("sakina_theme_auto_v1")) {
      localStorage.setItem("sakina_theme_auto_v1", "1");
      if (S.glassMode !== "glass-auto") { S.glassMode = "glass-auto"; saveSettings(); }
    }
  } catch (e) {}
  if (S.bgMode && !["aurora", "meteors", "stars", "orbs", "snow", "mist"].includes(S.bgMode)) {
    S.bgMode = "aurora";
    saveSettings();
  }
}
function saveSettings() { const o = {}; ["location","method","iqamahMin","customLat","customLng","customTZ","glassMode","digitStyle","colorTheme","digitAnimation","bgMode","digitSize","adhanSound","tickSound","enableSeconds","use24h","speechPauseEnabled","filtersEnabled","filterPreset"].forEach(k => o[k] = S[k]); localStorage.setItem("prayerAppSettings", JSON.stringify(o)); }

function getGeo() {
  if (S.location === "auto") return new Promise((ok, no) => { if (!navigator.geolocation) return no(); navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, tz: -(new Date().getTimezoneOffset()) / 60, label: "موقعك" }), no, { timeout: 8000 }); });
  if (S.location === "custom") {
    const lat = parseFloat($("#customLat")?.value);
    const lng = parseFloat($("#customLng")?.value);
    const tz = parseFloat($("#customTZ")?.value);
    return Promise.resolve({
      lat: Number.isFinite(lat) ? lat : (Number.isFinite(Number(S.customLat)) ? Number(S.customLat) : 24.7136),
      lng: Number.isFinite(lng) ? lng : (Number.isFinite(Number(S.customLng)) ? Number(S.customLng) : 46.6753),
      tz: Number.isFinite(tz) ? tz : (Number.isFinite(Number(S.customTZ)) ? Number(S.customTZ) : 3),
      label: "مخصص"
    });
  }
  const g = LOCATIONS[S.location] || LOCATIONS.Riyadh;
  return Promise.resolve({ ...g });
}

function getAdhanParams(methodId, lat) {
  if (typeof window.adhan === "undefined") return null;
  var CM = window.adhan.CalculationMethod;
  var m = parseInt(methodId, 10);
  var params;
  if (m === 4) params = CM.UmmAlQura();
  else if (m === 3) params = CM.MuslimWorldLeague();
  else if (m === 2) params = CM.Egyptian();
  else if (m === 1) params = CM.NorthAmerica();
  else if (m === 5) params = CM.Karachi();
  else if (m === 12) { params = CM.MuslimWorldLeague(); params.fajrAngle = 12; params.ishaAngle = 12; }
  else if (m === 13) params = CM.Turkey();
  else if (m === 14) { params = CM.MuslimWorldLeague(); params.fajrAngle = 16; params.ishaAngle = 15; }
  else params = CM.UmmAlQura();
  params.madhab = window.adhan.Madhab.Shafi;
  if (Math.abs(lat) >= 48) params.highLatitudeRule = window.adhan.HighLatitudeRule.recommended(new window.adhan.Coordinates(lat, 0));
  return params;
}

function formatTimeInTzOffset(dateObj, tzHours) {
  if (!dateObj || isNaN(dateObj.getTime())) return "00:00";
  var shifted = new Date(dateObj.getTime() + tzHours * 3600000);
  return String(shifted.getUTCHours()).padStart(2, "0") + ":" + String(shifted.getUTCMinutes()).padStart(2, "0");
}

function computeOfflineDay(dateObj, geo, methodId) {
  if (typeof window.adhan === "undefined") return null;
  var coords = new window.adhan.Coordinates(geo.lat, geo.lng);
  var params = getAdhanParams(methodId, geo.lat);
  if (!params) return null;
  var tzH = Number.isFinite(geo.tz) ? geo.tz : (-(new Date().getTimezoneOffset()) / 60);
  var pt = new window.adhan.PrayerTimes(coords, dateObj, params);
  var hj = hijriDate(dateObj);
  return {
    timings: {
      Fajr: formatTimeInTzOffset(pt.fajr, tzH),
      Sunrise: formatTimeInTzOffset(pt.sunrise, tzH),
      Dhuhr: formatTimeInTzOffset(pt.dhuhr, tzH),
      Asr: formatTimeInTzOffset(pt.asr, tzH),
      Maghrib: formatTimeInTzOffset(pt.maghrib, tzH),
      Isha: formatTimeInTzOffset(pt.isha, tzH),
    },
    date: {
      hijri: {
        day: String(hj.day),
        month: { number: hj.month, ar: hj.monthName },
        year: String(hj.year),
      },
    },
    meta: { timezone: "" },
  };
}

function computeOfflineMonth(year, month1Based, geo, methodId) {
  if (typeof window.adhan === "undefined") return null;
  var daysInMonth = new Date(year, month1Based, 0).getDate();
  var list = [];
  for (var d = 1; d <= daysInMonth; d++) {
    var dt = new Date(year, month1Based - 1, d, 12, 0, 0);
    var entry = computeOfflineDay(dt, geo, methodId);
    if (!entry) return null;
    list.push(entry);
  }
  return list;
}

async function fetchTimes() {
  if (_fetchingTimes) return;
  _fetchingTimes = true;
  try {
    const geo = await getGeo().catch(() => ({ ...LOCATIONS.Riyadh }));
    _activeGeo = { ...geo, ianaTz: "" };
    const now = new Date();
    _lastFetchDay = todayKey();
    const cacheKey = "prayerCalendar_" + now.getFullYear() + "-" + (now.getMonth() + 1) + "_" + geo.lat.toFixed(2) + "_" + geo.lng.toFixed(2) + "_" + S.method;

    function applyDay(day, sourceMode, monthData) {
      const t = day.timings;
      if (day.meta && day.meta.timezone) _activeGeo.ianaTz = day.meta.timezone;
      S.times = [
        { name: "الفجر", ar: "الفجر", en: "Fajr", time: t.Fajr },
        { name: "الشروق", ar: "الشروق", en: "Sunrise", time: t.Sunrise },
        { name: "الظهر", ar: "الظهر", en: "Dhuhr", time: t.Dhuhr },
        { name: "العصر", ar: "العصر", en: "Asr", time: t.Asr },
        { name: "المغرب", ar: "المغرب", en: "Maghrib", time: t.Maghrib },
        { name: "العشاء", ar: "العشاء", en: "Isha", time: t.Isha },
      ];
      const nextDayObj = monthData && monthData[now.getDate()];
      if (nextDayObj && nextDayObj.timings && nextDayObj.timings.Fajr) {
        _tomorrowFajr = nextDayObj.timings.Fajr;
      } else {
        const tom = computeOfflineDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0), _activeGeo, S.method);
        _tomorrowFajr = tom ? tom.timings.Fajr : t.Fajr;
      }
      const prevDayObj = monthData && now.getDate() >= 2 ? monthData[now.getDate() - 2] : null;
      if (prevDayObj && prevDayObj.timings && prevDayObj.timings.Isha) {
        _yesterdayIsha = prevDayObj.timings.Isha;
      } else {
        const yest = computeOfflineDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0), _activeGeo, S.method);
        _yesterdayIsha = yest ? yest.timings.Isha : null;
      }

      if (!_initialSeedDone) {
        _initialSeedDone = true;
        _adhanDay = todayKey();
        const nowMs = Date.now();
        for (const pt of S.times) {
          if (pt.name === "الشروق") continue;
          if (nowMs - makeDate(pt.time).getTime() > 15000) {
            _adhanAnnounced[pt.name] = true;
          }
        }
      }

      const h = day.date.hijri;
      const hijriAr = ["","محرم","صفر","ربيع الأول","ربيع الثاني","جمادى الأولى","جمادى الثانية","رجب","شعبان","رمضان","شوال","ذو القعدة","ذو الحجة"];
      const hMonthName = hijriAr[parseInt(h.month.number, 10)] || h.month.ar || h.month.en;
      if ($("#dateLine")) $("#dateLine").textContent = h.day + " " + hMonthName + " " + h.year + " هـ";
      if ($("#currentLocationLabel")) $("#currentLocationLabel").textContent = geo.label + " - " + localizedText("طريقة ", "Method: ") + (METHODS[S.method] || S.method);
      if ($("#statusLine")) {
        if (sourceMode === "offline-calc") $("#statusLine").textContent = localizedText("⚡ دون اتصال — حساب فلكي محلي (adhan)", "⚡ Offline — local astronomical calculation");
        else if (sourceMode === "cache") $("#statusLine").textContent = localizedText("⚡ دون اتصال — آخر بيانات محفوظة: ", "⚡ Offline — cached times: ") + now.toLocaleTimeString(sakinaLanguage() === "en" ? "en-US" : "ar-SA");
        else $("#statusLine").textContent = localizedText("آخر تحديث: ", "Last updated: ") + now.toLocaleTimeString(sakinaLanguage() === "en" ? "en-US" : "ar-SA");
      }
      findNext();
      buildTimeline();
    }

    try {
      const url = `${ALADHAN}/calendar/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}?latitude=${geo.lat}&longitude=${geo.lng}&method=${S.method}`;
      const res = await fetch(url);
      const json = await res.json();
      if (json.code !== 200) throw new Error("api");
      const day = json.data[now.getDate() - 1];
      if (!day) throw new Error("no data");
      try { localStorage.setItem(cacheKey, JSON.stringify(json.data)); } catch {}
      applyDay(day, "network", json.data);
      return;
    } catch (e) {
      console.warn("Aladhan fetch failed, trying cache/offline:", e);
    }

    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey));
      const day = cached && cached[now.getDate() - 1];
      if (day) { applyDay(day, "cache", cached); return; }
    } catch {}

    const offlineMonth = computeOfflineMonth(now.getFullYear(), now.getMonth() + 1, geo, S.method);
    const offlineDay = offlineMonth && offlineMonth[now.getDate() - 1];
    if (offlineDay) {
      applyDay(offlineDay, "offline-calc", offlineMonth);
      return;
    }

    if ($("#statusLine")) $("#statusLine").textContent = localizedText("خطأ في تحميل المواعيد — تحقق من الاتصال", "Failed to load prayer times");
  } finally {
    _fetchingTimes = false;
  }
}

function findNext() {
  const now = new Date();
  S.nextIdx = 0;
  for (let i = 0; i < S.times.length; i++) {
    if (S.times[i].name === "الشروق") continue;
    if (makeDate(S.times[i].time) > now) { S.nextIdx = i; return; }
  }
  S.nextIdx = 0;
}

function updateDisplay() {
  updateClock();
  if (_lastFetchDay && todayKey() !== _lastFetchDay) {
    fetchTimes();
  }
  if (!S.times.length || S.nextIdx < 0) return;
  let pt = S.times[S.nextIdx];
  let diff = makeDate(pt.time).getTime() - Date.now();
  if (diff < 0) {
    findNext();
    pt = S.times[S.nextIdx];
    diff = makeDate(pt.time).getTime() - Date.now();
    if (diff < 0) {
      diff = makeDate(_tomorrowFajr || pt.time, 1).getTime() - Date.now();
    }
    buildTimeline();
  }
  const sec = Math.floor(diff / 1000);
  const rawH = String(Math.floor(sec / 3600)).padStart(2, "0");
  const rawM = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const rawS = String(sec % 60).padStart(2, "0");
  const useArabicDigits = S.digitStyle === "digit-arabic";
  const h = useArabicDigits ? toArabicNum(rawH) : rawH;
  const m = useArabicDigits ? toArabicNum(rawM) : rawM;
  const s = useArabicDigits ? toArabicNum(rawS) : rawS;
  const hEl = $("#hours"), mEl = $("#minutes"), sEl = $("#seconds");
  if (hEl && hEl.textContent !== h) { hEl.dataset.value = hEl.textContent || h; hEl.textContent = h; pulse(hEl); }
  if (mEl && mEl.textContent !== m) { mEl.dataset.value = mEl.textContent || m; mEl.textContent = m; pulse(mEl); }
  if (sEl && sEl.textContent !== s) { sEl.dataset.value = sEl.textContent || s; sEl.textContent = s; pulse(sEl); }
  if ($("#nextPrayerName")) $("#nextPrayerName").textContent = prayerDisplayName(pt);
  if ($("#nextPrayerTime")) $("#nextPrayerTime").textContent = fmt12(pt.time);
  updateTimelineProgress();
  updateIqamah();
  checkAdhanTime();
  _updatePrayerGlow();
}

// الساعة الحية + التاريخ الميلادي (أعلى الوسط)
function updateClock() {
  const el = $("#liveClock");
  if (!el) return;
  const now = new Date();
  const isEnglish = sakinaLanguage() === "en";
  const locale = isEnglish ? "en-US" : "ar-SA-u-ca-gregory";
  const timeOptions = { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: !S.use24h };
  try {
    el.textContent = new Intl.DateTimeFormat(locale, timeOptions).format(now);
  } catch (e) {
    el.textContent = now.toLocaleTimeString(isEnglish ? "en-US" : "ar-EG", timeOptions);
  }
  const dEl = $("#gregorianDate");
  if (dEl && (!dEl.textContent || now.getSeconds() === 0 || dEl.dataset.locale !== locale)) {
    const dateOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
    try {
      dEl.textContent = now.toLocaleDateString(locale, dateOptions);
    } catch (e) {
      dEl.textContent = now.toLocaleDateString(isEnglish ? "en-US" : "ar-EG", dateOptions);
    }
    dEl.dataset.locale = locale;
  }
}

function pulse(el) {
  el.classList.remove("digit-changing");
  requestAnimationFrame(() => {
    el.classList.add("digit-changing");
    setTimeout(() => el.classList.remove("digit-changing"), 650);
  });
}

// تبديل صنف فقط عند الحاجة: الإضافة/الإزالة غير الضرورية كل ثانية تعيد حساب أنماط الصفحة (مكلف على الهواتف)
function setClass(el, name, on) { if (el && el.classList.contains(name) !== on) el.classList.toggle(name, on); }

function updateIqamah() {
  const banner = $("#iqamahAlert");
  if (!banner) return;
  const iqMin = parseInt(S.iqamahMin, 10) || 0;
  if (iqMin <= 0 || !S.times.length) { setClass(banner, "active", false); return; }
  const iqSec = iqMin * 60;
  // الإقامة تُعدّ بعد الأذان: ابحث عن آخر صلاة دخل وقتها اليوم (عدا الشروق)، أو عشاء الأمس بعد منتصف الليل
  const now = Date.now();
  let lastPassed = -1, lastTime = 0;
  for (let i = 0; i < S.times.length; i++) {
    if (S.times[i].name === "الشروق") continue;
    const t = makeDate(S.times[i].time).getTime();
    if (t <= now && t > lastTime) { lastTime = t; lastPassed = i; }
  }
  if (lastPassed === -1 && _yesterdayIsha) {
    const yIsha = makeDate(_yesterdayIsha, -1).getTime();
    if (yIsha <= now) { lastTime = yIsha; lastPassed = 5; }
  }
  if (lastPassed === -1) { setClass(banner, "active", false); return; }
  const elapsed = Math.floor((now - lastTime) / 1000);
  if (elapsed >= 0 && elapsed < iqSec) {
    const rem = iqSec - elapsed;
    setClass(banner, "active", true);
    if ($("#iqamahCountdown")) $("#iqamahCountdown").textContent = String(Math.floor(rem / 60)).padStart(2, "0") + ":" + String(rem % 60).padStart(2, "0");
  } else {
    setClass(banner, "active", false);
  }
}

function getTimelineProgressPercent(nowMs) {
  if (!S.times.length || S.nextIdx < 0 || S.times.length < 2) return 0;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nextIdx = S.nextIdx;
  // الانتقال الليلي من العشاء إلى الفجر يلتف بين طرفي الشريط؛ نعرض نهايته
  // بعد العشاء وبدايته قبل الفجر، ثم نستخدم حساباً متصلاً لبقية اليوم.
  if (nextIdx === 0) {
    const firstTime = makeDate(S.times[0].time).getTime();
    return now > firstTime ? 100 : 0;
  }
  const previousIdx = nextIdx - 1;
  const previousTime = makeDate(S.times[previousIdx].time).getTime();
  const nextTime = makeDate(S.times[nextIdx].time).getTime();
  const total = nextTime - previousTime;
  const localProgress = total > 0 ? Math.max(0, Math.min(1, (now - previousTime) / total)) : 0;
  return ((previousIdx + localProgress) / (S.times.length - 1)) * 100;
}

function updateTimelineProgress(nowMs) {
  const prog = $("#timelineProgress");
  if (!prog) return;
  const progress = getTimelineProgressPercent(nowMs);
  prog.style.width = progress.toFixed(4) + "%";
  // يبدأ الخط من بداية اتجاه الواجهة: اليمين للعربية واليسار للإنجليزية.
  prog.style.insetInlineStart = "0";
  prog.style.insetInlineEnd = "auto";
}

function buildTimeline() {
  const list = $("#prayerList");
  if (!list) return;
  list.innerHTML = "";
  const icons = ["☀️", "🌅", "🌤️", "⛅", "🌅", "🌙"];
  S.times.forEach((pt, i) => {
    const chip = document.createElement("div");
    chip.className = "prayer-chip" + (i === S.nextIdx ? " active" : "");
    chip.innerHTML = "<strong>" + (icons[i] || "") + " " + prayerDisplayName(pt) + "</strong><span>" + fmt12(pt.time) + "</span>";
    list.appendChild(chip);
  });
  updateTimelineProgress();
}

function getAudioCtx() {
  if (!S.audioCtx) try { S.audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  return S.audioCtx;
}
window.getAudioCtx = getAudioCtx;

// ============================================================
// نظام الفلاتر الصوتية الروحانية - مستقل ولا يكسر التشغيل
// ============================================================
var _fNodes = {};        // nodes الفلاتر
var _fReady = false;     // هل السلسلة جاهزة

function _buildFilters() {
  var ctx = S.audioCtx;
  if (!ctx || _fReady) return;
  try {
    // === سلسلة الفلاتر الكاملة ===
    // source -> inputGain -> bassWarm -> midClear -> presence -> highCut -> comp -> master -> destination
    // inputGain يضمن وصول الصوت حتى لو كل الفلاتر gain=0

    var inputGain = ctx.createGain();
    inputGain.gain.value = 1.0; // دائماً مفتوح

    var bassWarm = ctx.createBiquadFilter();
    bassWarm.type = "lowshelf"; bassWarm.frequency.value = 200; bassWarm.gain.value = 0;

    var midClear = ctx.createBiquadFilter();
    midClear.type = "peaking"; midClear.frequency.value = 1400; midClear.Q.value = 1.0; midClear.gain.value = 0;

    var presence = ctx.createBiquadFilter();
    presence.type = "peaking"; presence.frequency.value = 3200; presence.Q.value = 0.85; presence.gain.value = 0;

    var highCut = ctx.createBiquadFilter();
    highCut.type = "highshelf"; highCut.frequency.value = 7500; highCut.gain.value = 0;

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 12; comp.ratio.value = 3;
    comp.attack.value = 0.005; comp.release.value = 0.3;

    var master = ctx.createGain(); master.gain.value = 1.0;

    // ربط السلسلة: inputGain -> bassWarm -> midClear -> presence -> highCut -> comp -> [Equalizer] -> [Reverb] -> master -> destination
    inputGain.connect(bassWarm); bassWarm.connect(midClear); midClear.connect(presence);
    presence.connect(highCut); highCut.connect(comp);

    var chainTail = comp;
    if (window.AdhanEnhancements) {
      var eq = window.AdhanEnhancements.Equalizer;
      var rv = window.AdhanEnhancements.ReverbEngine;
      if (eq && typeof eq.init === "function") {
        eq.init(ctx);
        if (eq.ready && typeof eq.connectChain === "function") {
          var eqOut = ctx.createGain();
          eqOut.gain.value = 1.0;
          eq.connectChain(chainTail, eqOut);
          chainTail = eqOut;
        }
      }
      if (rv && typeof rv.init === "function") {
        var rvOut = ctx.createGain();
        rvOut.gain.value = 1.0;
        var reverbInput = chainTail;
        reverbInput.connect(rvOut);
        rv.init(ctx).then(function() {
          if (rv.ready && !rv._connected) {
            try { reverbInput.disconnect(rvOut); } catch(e) {}
            rv.connect(reverbInput, rvOut);
          }
        }).catch(function() {});
        chainTail = rvOut;
      }
    }
    chainTail.connect(master);
    master.connect(ctx.destination);

    _fNodes = { input: inputGain, output: master, inputGain, bassWarm, midClear, presence, highCut, comp };
    _fReady = true;
    window._fNodesOutput = master; // expose for CustomViz
  } catch(e) { _fReady = false; _fNodes = {}; }
}

// ربط عنصر صوت بالفلاتر - آمن تماماً
function connectAudioToFilters(audioEl) {
  if (!audioEl) return false;
  _buildFilters();
  if (!_fReady || !_fNodes.input) return false;
  // إذا لم يكن للعنصر MediaElementSource بعد، أنشئه من خلال _initAnalyser
  if (!audioEl._fSrc) _initAnalyser(audioEl);
  _applyPreset(S.filterPreset || "spiritual", S.filtersEnabled && S.filterPreset !== "none");
  return true;
}

function _applyPreset(preset, enabled) {
  if (!_fReady || !_fNodes.bassWarm) return;
  var ctx = S.audioCtx; if (!ctx) return;
  var now = ctx.currentTime;
  var p = {
    spiritual: { bass:1.8, mid:1.2, pres:1.5, high:-2.5, master:1.0 },
    natural:   { bass:0.8, mid:0.5, pres:0.6, high:-1.0, master:1.0 },
    bass_warm: { bass:3.5, mid:0.8, pres:1.0, high:-4.0, master:0.95 },
    crystal:   { bass:0.3, mid:1.8, pres:3.0, high:-0.5, master:1.0 },
    crystal2:  { bass:0.2, mid:2.0, pres:2.5, high:0.0, master:1.0 },
    bassboost: { bass:4.5, mid:1.2, pres:0.8, high:-3.0, master:0.95 },
    vocal:     { bass:0.5, mid:2.2, pres:2.8, high:1.0, master:1.0 },
    none:      { bass:0.0, mid:0.0, pres:0.0, high:0.0,  master:1.0 },
  }[preset] || { bass:1.8, mid:1.2, pres:1.5, high:-2.5, master:1.0 };
  // إذا معطل: كل الفلاتر gain=0 لكن inputGain=1 -> صوت نقي بدون تأثير
  var sc = (enabled && preset !== "none") ? 1 : 0;
  try {
    var t = 0.2;
    _fNodes.bassWarm.gain.setTargetAtTime(p.bass * sc, now, t);
    _fNodes.midClear.gain.setTargetAtTime(p.mid  * sc, now, t);
    _fNodes.presence.gain.setTargetAtTime(p.pres * sc, now, t);
    _fNodes.highCut.gain.setTargetAtTime( p.high * sc, now, t);
    _fNodes.output.gain.setTargetAtTime(  p.master,    now, t);
    _fNodes.inputGain.gain.setTargetAtTime(1.0,        now, t); // دائماً مفتوح
  } catch(e) {}
}

function _updateFilterStatus() {
  var dot = $("#filterDot"), txt = $("#filterStatusText");
  if (!dot || !txt) return;
  if (!S.filtersEnabled || S.filterPreset === "none") {
    dot.className = "filter-dot"; txt.textContent = "⚪ الفلاتر معطلة - فعّلها من الإعدادات للإذاعة";
  } else {
    var labels = { spiritual:"🎵 روحاني: دفء + وضوح + ضغط ناعم", natural:"🌿 طبيعي: معالجة خفيفة", bass_warm:"🎸 جهير دافئ: صوت عميق", crystal:"💎 كريستالي: وضوح تجويد", crystal2:"🔮 كريستال 2: وضوح فائق", bassboost:"🔊 تعزيز الباس: قوة مرتفعة", vocal:"🎤 صوتي: مؤثرات صوتية" };
    dot.className = "filter-dot active";
    txt.textContent = labels[S.filterPreset] || labels.spiritual;
  }
}

function playTick() {
  if (!S.enableSeconds) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const cfgs = { chime: { f: 1200, t: 0.06, v: 0.06 }, mechanical: { f: 800, t: 0.04, type: "square", v: 0.03 }, heartbeat: { f: 60, t: 0.15, v: 0.07 }, deepSoft: { f: 200, t: 0.12, v: 0.04 }, sparkle: { f: 3000, t: 0.05, v: 0.03 }, clockwork: { f: 1000, t: 0.03, type: "square", v: 0.02 }, soft: { f: 400, t: 0.06, v: 0.03 }, wood: { f: 300, t: 0.06, type: "triangle", v: 0.03 }, pulse: { f: 80, t: 0.1, v: 0.06 }, metronome: { f: 900, t: 0.04, type: "triangle", v: 0.05 }, bell: { f: 1500, t: 0.15, v: 0.04 } };
  const c = cfgs[S.tickSound] || cfgs.chime;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.connect(gain); gain.connect(ctx.destination);
  osc.type = c.type || "sine";
  osc.frequency.setValueAtTime(c.f, ctx.currentTime);
  gain.gain.setValueAtTime(c.v, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + c.t);
  osc.start(ctx.currentTime); osc.stop(ctx.currentTime + c.t + 0.01);
}

const ADHAN_SOUNDS = {
  // ملفات أذان محلية: متاحة دون اتصال ولا تعتمد على وكيل أو مصدر خارجي.
  makkah: "/audio/adhan/makkah.mp3",
  alafasy: "/audio/adhan/alafasy.mp3",
  refaat: "/audio/adhan/refaat.mp3",
  qatami: "/audio/adhan/qatami.mp3",
};
// flag: هل تفاعل المستخدم مع الصفحة؟
let userHasInteracted = false;
let adhanPending = false; // أذان بانتظار إذن التشغيل
let _notifPermissionRequested = false;
let _radioPausedForAdhan = false;
let _adhanPlaybackRun = 0;

// طلب إذن إشعارات النظام (مرة واحدة عند أول تفاعل مع الصفحة)
function requestNotificationPermission() {
  if (_notifPermissionRequested) return;
  _notifPermissionRequested = true;
  try {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(function() {});
    }
  } catch (e) {}
}

// إشعار نظام عند دخول وقت الأذان (يظهر حتى عند التبويب في الخلفية)
function showSystemAdhanNotification(prayerName) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var notif = new Notification("حان الآن وقت صلاة " + prayerName, {
      body: "﷽  أذّن ولا تنسَ الصلاة على النبي ﷺ",
      icon: "/icons/icon-192.png",
      tag: "adhan-" + todayKey() + "-" + prayerName,
      silent: true,
    });
    notif.onclick = function() {
      try { if (window.sakinaDesktop && typeof window.sakinaDesktop.showWindow === "function") window.sakinaDesktop.showWindow(); } catch (e) {}
      try { window.focus(); } catch (e) {}
      notif.close();
      if (window._playPendingAdhan) window._playPendingAdhan();
    };
    setTimeout(function() { notif.close(); }, 60000);
  } catch (e) {}
}

function pauseRadioForAdhan() {
  if (_radioPlaying && _radioAudio && !_radioAudio.paused) {
    _radioPausedForAdhan = true;
    _radioAudio.pause();
    var track = $("#radioTrackTitle");
    if (track) track.textContent = localizedText("متوقف مؤقتاً للأذان", "Paused for Adhan");
  }
}

function resumeRadioAfterAdhan() {
  if (!_radioPausedForAdhan) return;
  _radioPausedForAdhan = false;
  if (_radioAudio) {
    _radioAudio.play().then(function() {
      updateRadioDisplay();
    }).catch(function() {
      var track = $("#radioTrackTitle");
      if (track) track.textContent = localizedText("تعذر استئناف الإذاعة تلقائياً", "Unable to resume radio automatically");
    });
  }
}

function playAdhanFallback(onComplete) {
  const ctx = getAudioCtx();
  if (!ctx) { if (onComplete) onComplete(); return; }
  [880, 660, 880, 660].forEach(function(freq, i) {
    setTimeout(function() {
      var osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
      osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 1.3);
    }, i * 1400);
  });
  setTimeout(function() { if (onComplete) onComplete(); }, 5800);
}

function startAdhanPlayback(allowPendingUiOnBlock) {
  if (S.adhanSound === "none") return;
  try { var ac = S.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); S.audioCtx = ac; } catch(e) {}
  pauseRadioForAdhan();
  const complete = function() {
    setDesktopPlaybackActive();
    resumeRadioAfterAdhan();
  };
  if (S.adhanSound === "beep") {
    playAdhanFallback(complete);
    return;
  }
  var audio = $("#adhanAudioPlayer");
  if (!audio) { complete(); return; }
  var url = ADHAN_SOUNDS[S.adhanSound] || ADHAN_SOUNDS.makkah;
  var run = ++_adhanPlaybackRun;
  var settled = false;
  var settle = function() {
    if (settled || run !== _adhanPlaybackRun) return;
    settled = true;
    audio.removeEventListener("ended", onEnded);
    audio.removeEventListener("error", onError);
    complete();
  };
  var onEnded = function() { settle(); };
  var onError = function(err) {
    if (settled || run !== _adhanPlaybackRun) return;
    settled = true;
    audio.removeEventListener("ended", onEnded);
    audio.removeEventListener("error", onError);
    if (allowPendingUiOnBlock && err && err.name === "NotAllowedError") {
      adhanPending = true;
      showAdhanNotification();
      complete();
      return;
    }
    playAdhanFallback(complete);
  };
  _initAnalyser(audio);
  audio.addEventListener("ended", onEnded, { once: true });
  audio.addEventListener("error", onError, { once: true });
  audio.src = url;
  audio.volume = 1.0;
  audio.play().then(function() {
    adhanPending = false;
    setDesktopPlaybackActive();
  }).catch(function(err) {
    onError(err);
  });
}

function playAdhan() {
  if (S.adhanSound === "none") return;
  var isDesktop = !!(window.sakinaDesktop && window.sakinaDesktop.isElectron);
  if (!userHasInteracted && !isDesktop) {
    adhanPending = true;
    showAdhanNotification();
    return;
  }
  startAdhanPlayback(isDesktop && !userHasInteracted);
}

function showAdhanNotification() {
  if (document.getElementById("adhan-notification")) return;
  var notif = document.createElement("div");
  notif.id = "adhan-notification";
  var inner = document.createElement("div");
  inner.className = "adhan-notif-inner";
  var bell = document.createElement("span");
  bell.className = "adhan-bell";
  bell.textContent = "\u{1F54C}";
  var txt = document.createElement("span");
  txt.className = "adhan-notif-text";
  txt.textContent = "\u062D\u0627\u0646 \u0648\u0642\u062A \u0627\u0644\u0623\u0630\u0627\u0646";
  var btnPlay = document.createElement("button");
  btnPlay.className = "adhan-notif-btn";
  btnPlay.textContent = "\u25BA \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0623\u0630\u0627\u0646";
  btnPlay.onclick = function() { window._playPendingAdhan(); };
  var btnClose = document.createElement("button");
  btnClose.className = "adhan-notif-close";
  btnClose.textContent = "\u2715";
  btnClose.onclick = function() { notif.remove(); };
  inner.appendChild(bell);
  inner.appendChild(txt);
  inner.appendChild(btnPlay);
  inner.appendChild(btnClose);
  notif.appendChild(inner);
  document.body.appendChild(notif);
  setTimeout(function() { if (notif.parentNode) notif.remove(); }, 60000);
}

window._playPendingAdhan = function() {
  userHasInteracted = true;
  adhanPending = false;
  var notif = document.getElementById("adhan-notification");
  if (notif) notif.remove();
  startAdhanPlayback();
};

let lastAdhanPrayer = "";
let _adhanDay = "";            // اليوم الذي سُجّلت له إعلانات الأذان
let _adhanAnnounced = {};      // الصلوات التي أُذّن لها اليوم (الاسم -> true)
let _adhanWarned = {};         // الصلوات التي أُذّن لها من نافذة ما قبل الموعد
let _adhanRetried = "";        // صلاة أُعيدت محاولة أذانها (تعويض الحجب مرة واحدة)

function checkAdhanTime() {
  if (!S.times.length) return;
  const now = Date.now();
  // إعادة ضبط يومية: كل يوم جديد تبدأ إعلانات الأذان من الصفر
  const day = todayKey();
  if (day !== _adhanDay) {
    _adhanDay = day;
    _adhanAnnounced = {};
    _adhanWarned = {};
    lastAdhanPrayer = "";
  }
  const CATCHUP_MS = 5 * 60 * 1000; // مهلة تعويض 5 دقائق (تبويب خلفي/عودة متأخرة)

  for (const pt of S.times) {
    if (pt.name === "الشروق") continue;
    const diff = makeDate(pt.time).getTime() - now;
    const passed = diff <= 0 && diff > -CATCHUP_MS;
    if (passed && !_adhanAnnounced[pt.name]) {
      _adhanAnnounced[pt.name] = true;
      lastAdhanPrayer = pt.name;
      if (S.adhanSound !== "none") playAdhan();
      showSystemAdhanNotification(pt.ar);
      setTimeout(function() {
        if (window.VisualEffects) window.VisualEffects.celebrate("prayer");
      }, 1500);
    }
  }
  if (adhanPending) {
    const lastPassed = S.times.some(function(pt) {
      return pt.name !== "الشروق" && makeDate(pt.time).getTime() <= now && (now - makeDate(pt.time).getTime()) < CATCHUP_MS;
    });
    if (!lastPassed) {
      adhanPending = false;
      var notif = document.getElementById("adhan-notification");
      if (notif) notif.remove();
    }
  }
}

function _updatePrayerGlow() {
  if (!S.times.length || S.nextIdx < 0) return;
  const stage = document.querySelector(".stage");
  if (!stage) return;
  const now = Date.now();
  // قبل الأذان بـ 5 دقائق → أخضر (نظرة على الصلاة التالية)
  const nextPt = S.times[S.nextIdx];
  const nextTime = makeDate(nextPt.time).getTime();
  let diff = nextTime - now;
  if (diff < 0) diff = makeDate(_tomorrowFajr || nextPt.time, 1).getTime() - now;
  if (diff / 60000 <= 5) {
    setClass(stage, "prayer-approaching", true);
    setClass(stage, "prayer-adhan", false);
    return;
  }
  // بعد الأذان بـ 5 دقائق → أحمر (نظرة على الصلاة السابقة)
  // findNext() سبق وتقدّم إلى التالية، لذا نرجع خطوة للخلف
  let prevIdx = S.nextIdx - 1;
  if (prevIdx < 0) prevIdx = S.times.length - 1;
  if (S.times[prevIdx] && S.times[prevIdx].name === "الشروق") {
    prevIdx--;
    if (prevIdx < 0) prevIdx = S.times.length - 1;
  }
  if (S.times[prevIdx]) {
    const prevTime = makeDate(S.times[prevIdx].time).getTime();
    const afterDiff = now - prevTime;
    if (afterDiff >= 0 && afterDiff / 60000 <= 5) {
      setClass(stage, "prayer-adhan", true);
      setClass(stage, "prayer-approaching", false);
      return;
    }
  }
  setClass(stage, "prayer-approaching", false);
  setClass(stage, "prayer-adhan", false);
}

function initBackground() {
  if (bgAnimId) { cancelAnimationFrame(bgAnimId); bgAnimId = null; }
  // المحرك الزجاجي الفاخر الجديد (مدمج — يعمل دائماً، بدون CDN)
  if (window.LuxuryBG) {
    window.LuxuryBG.start(S.bgMode || "aurora");
    return;
  }
  // احتياط: النظام القديم
  if (window.VisualEffects) {
    window.VisualEffects.startBackground(S.bgMode || "aurora");
  }
}

// ─── AudioAnalyser للتفاعل مع الصوت ───
let _analyser = null, _analyserData = null, _analyserSource = null;

function _resetAnalyser() {
  if (_analyser) {
    try {
      if (_fReady && _fNodes.output) { try { _fNodes.output.disconnect(_analyser); } catch(e) {} }
      _analyser.disconnect();
    } catch(e) {}
    _analyser = null; _analyserData = null;
    window._appAnalyser = null; window._appAnalyserData = null;
  }
}

function _initAnalyser(audioEl) {
  _resetAnalyser();
  if (!audioEl) return;
  var ctx = null;
  try {
    ctx = getAudioCtx(); if (!ctx) return;
    if (ctx.state === "suspended") { try { ctx.resume(); } catch(re) {} }
    // إنشاء MediaElementSource مرة واحدة لكل عنصر
    if (!audioEl._fSrc) {
      _analyserSource = ctx.createMediaElementSource(audioEl);
      audioEl._fSrc = _analyserSource;
      // أول مرة: وصل المصدر بالوجهة (بدون محلل — يحافظ على الصوت فوراً)
      _analyserSource.connect(ctx.destination);
    } else {
      _analyserSource = audioEl._fSrc;
    }
    // بناء سلسلة الفلاتر إن لم تكن جاهزة
    _buildFilters();
    // إنشاء محلل جديد وتركيبه على السلسلة دون كسر الصوت
    _analyser = ctx.createAnalyser();
    _analyser.fftSize = 2048;
    _analyser.smoothingTimeConstant = 0.75;
    _analyserData = new Uint8Array(_analyser.frequencyBinCount);
    window._appAnalyser = _analyser;
    window._appAnalyserData = _analyserData;
    if (_fReady) {
      // الفلاتر جاهزة: المصدر متصل بالوجهة مباشرة، نحتاج لإعادة التوصيل عبر الفلاتر
      // مصدر → فلاتر → destination + محلل
      try { _analyserSource.disconnect(); } catch(e) {}
      _analyserSource.connect(_fNodes.inputGain);
      // master متصل بـ destination مسبقاً من _buildFilters
      _fNodes.output.connect(_analyser);
      window._fNodesOutput = _fNodes.output;
    } else {
      // بدون فلاتر: المصدر → destination مسبقاً، فقط أضف المحلل
      _analyserSource.connect(_analyser);
      // المحلل لا يحتاج توصيل بـ destination — الصوت يمر عبر التوصيلة المباشرة
      window._fNodesOutput = _analyser;
    }
    if (window.FreqAnalyzer) window.FreqAnalyzer.connectAudio(audioEl);
    if (window.CustomViz && typeof window.CustomViz.reconnect === "function") window.CustomViz.reconnect();
  } catch(e) {
    _analyser = null; _analyserData = null;
    window._appAnalyser = null; window._appAnalyserData = null;
    // تأمين: إذا فشل أي شيء، نضمن وصول الصوت لمكبر الصوت مباشرة
    if (_analyserSource && ctx) {
      try { _analyserSource.disconnect(); } catch(ex) {}
      try { _analyserSource.connect(ctx.destination); } catch(ex) {}
    }
  }
}

function _getAudioLevel() {
  if (!_analyser || !_analyserData) return 0;
  _analyser.getByteFrequencyData(_analyserData);
  var sum = 0;
  for (var i = 0; i < _analyserData.length; i++) sum += _analyserData[i];
  return sum / (_analyserData.length * 255);
}

function getProgress() { if (!S.times.length || S.nextIdx < 0) return 0; let si = S.nextIdx - 1; if (si < 0) si = S.times.length - 1; const total = makeDate(S.times[S.nextIdx].time).getTime() - makeDate(S.times[si].time).getTime(); const elapsed = Date.now() - makeDate(S.times[si].time).getTime(); return total > 0 ? Math.max(0, Math.min(1, elapsed / total)) : 0; }

// ===== Islamic Panel: Data Loading =====
var _islamicDataLoading = false;
function ensureIslamicData(callback) {
  if (AZKAR_CACHE.loaded && AZKAR_CACHE.data) { if (callback) callback(AZKAR_CACHE.data); return; }
  if (_islamicDataLoading) { setTimeout(function() { ensureIslamicData(callback); }, 300); return; }
  _islamicDataLoading = true;
  loadIslamicData().then(function(data) {
    _islamicDataLoading = false;
    if (callback) callback(data);
  });
}

// ===== Tab: أذكار =====
function renderAzkar(catId) {
  var c = $("#azkarContent"); if (!c) return;
  ensureIslamicData(function(data) {
    var azkarCategories = data.filter(function(g) {
      return g.category.indexOf("أذكار") === 0 || g.category === "الأذكار بعد السلام من الصلاة";
    });
    if (azkarCategories.length === 0) azkarCategories = data.slice(0, 3);
    var activeCat = catId != null ? catId : 0;
    if (activeCat >= azkarCategories.length) activeCat = 0;
    var cat = azkarCategories[activeCat];
    if (!cat) { c.innerHTML = "<p style='text-align:center;color:var(--muted);'>لا توجد أذكار متاحة</p>"; return; }
    var h = '<div class="azkar-cat-select">';
    azkarCategories.forEach(function(g, i) {
      h += '<button class="cat-pill' + (i === activeCat ? ' active' : '') + '" data-cat-idx="' + i + '">' + escapeHtml(g.category) + '</button>';
    });
    h += '</div>';
    if (ADHKAR_AUDIO[cat.category]) {
      h += '<div class="adhkar-audio-bar">🔊 <button class="adhkar-play-btn" data-cat="' + escapeHtml(cat.category) + '">تشغيل الأذكار صوتياً</button> <button class="adhkar-stop-btn" style="display:none">⏹ إيقاف</button></div>';
    }
    h += '<div class="azkar-list">';
    cat.array.forEach(function(zk, j) {
      var key = "zikr_" + activeCat + "_" + j;
      var cur = parseInt(localStorage.getItem(key) || "0");
      var done = cur >= zk.count;
      h += '<div class="zekr-card"><div class="zekr-text">' + escapeHtml(zk.text) + '</div><div class="zekr-meta"><span>' + (zk.count > 1 ? zk.count + ' مرة' : 'مرة واحدة') + '</span><button class="counter-btn' + (done ? ' done' : '') + '" data-key="' + key + '" data-max="' + zk.count + '">' + cur + ' / ' + zk.count + '</button></div></div>';
    });
    h += '</div>';
    c.innerHTML = h;
    c.querySelectorAll(".cat-pill").forEach(function(b) {
      b.addEventListener("click", function() { renderAzkar(parseInt(b.dataset.catIdx, 10)); });
    });
    c.querySelectorAll(".counter-btn").forEach(function(b) {
      b.addEventListener("click", function() {
        var key = b.dataset.key, mx = parseInt(b.dataset.max);
        var cur = parseInt(localStorage.getItem(key) || "0");
        if (cur < mx) { cur++; localStorage.setItem(key, String(cur)); renderAzkar(activeCat); }
      });
    });
    var playBtn = c.querySelector(".adhkar-play-btn");
    var stopBtn = c.querySelector(".adhkar-stop-btn");
    if (playBtn) playBtn.addEventListener("click", function() {
      var catName = playBtn.dataset.cat;
      var urls = ADHKAR_AUDIO[catName];
      if (urls && urls.length) {
        stopAdhkarAudio();
        playAdhkarAudio(urls, 0);
        if (playBtn) playBtn.style.display = "none";
        if (stopBtn) stopBtn.style.display = "inline-block";
      }
    });
    if (stopBtn) stopBtn.addEventListener("click", function() {
      stopAdhkarAudio();
      stopBtn.style.display = "none";
      if (playBtn) playBtn.style.display = "inline-block";
    });
  });
}

// ===== Tab: أدعية =====
var _duaLastTerm = "";
var _duaRenderToken = 0;
function renderDuasGrid(grid, duaCats, term) {
  if (!grid) return;
  var h = "";
  var matchCount = 0;
  var normTerm = term.trim();
  duaCats.forEach(function(cat) {
    var catMatch = !normTerm || (cat.category || "").indexOf(normTerm) !== -1;
    var textMatch = !normTerm || cat.array.some(function(zk) { return (zk.text || "").indexOf(normTerm) !== -1; });
    if (!catMatch && !textMatch) return;
    matchCount++;
    var firstText = cat.array.length > 0 ? cat.array[0].text.substring(0, 80) + "..." : "";
    h += '<div class="dua-cat-card" data-cat-name="' + escapeHtml(cat.category || "") + '"><div class="dua-cat-title">' + escapeHtml(cat.category || "") + '</div><div class="dua-cat-preview">' + escapeHtml(firstText) + '</div><div class="dua-cat-count">' + cat.array.length + ' دعاء</div></div>';
  });
  if (matchCount === 0 && normTerm) {
    h += '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--muted);">لا توجد نتائج لـ "' + escapeHtml(normTerm) + '"</div>';
  }
  grid.innerHTML = h;
  grid.querySelectorAll(".dua-cat-card").forEach(function(card) {
    card.addEventListener("click", function() { showDuasInCategory(card.dataset.catName); });
  });
}

function renderDuas(searchTerm) {
  var c = $("#azkarContent"); if (!c) return;
  _duaLastTerm = searchTerm || "";
  var renderToken = ++_duaRenderToken;
  ensureIslamicData(function(data) {
    if (renderToken !== _duaRenderToken) return;
    var duaCats = data.filter(function(g) {
      var cat = (g.category || "").toLowerCase();
      return cat.indexOf("دعاء") !== -1 || cat.indexOf("أدعية") !== -1 || cat.indexOf("الشفاء") !== -1 || cat.indexOf("رزق") !== -1 || cat.indexOf("سفر") !== -1 || cat.indexOf("حفظ") !== -1 || cat.indexOf("ميت") !== -1 || cat.indexOf("أذكار") !== -1 || cat.indexOf("استغفار") !== -1 || cat.indexOf("نوم") !== -1 || cat.indexOf("صيام") !== -1 || cat.indexOf("قدر") !== -1;
    });
    if (duaCats.length < 5) duaCats = data;
    var existingInput = c.querySelector("#duaSearchInput");
    var existingGrid = c.querySelector(".dua-cats-grid");
    if (existingInput && existingGrid) {
      renderDuasGrid(existingGrid, duaCats, _duaLastTerm);
      return;
    }
    var term = _duaLastTerm.trim();
    var h = '<div class="dua-search"><input type="text" id="duaSearchInput" class="dua-search-input" placeholder="🔍 ابحث في الأدعية والذكريات..." value="' + escapeHtml(term) + '"></div>';
    h += '<a href="/dua.html" target="_blank" style="display:block;text-align:center;padding:10px 14px;margin:0 0 10px;border-radius:10px;border:1px solid var(--accent-gold);background:var(--accent-glow);color:var(--accent-gold);text-decoration:none;font-size:0.85rem;font-weight:500;transition:0.3s">📖 خزينة الأدعية المباركة — مناجاة الصحابة والأولياء والعلماء ←</a>';
    h += '<div class="dua-cats-grid"></div>';
    c.innerHTML = h;
    renderDuasGrid(c.querySelector(".dua-cats-grid"), duaCats, term);
    var inp = $("#duaSearchInput");
    if (inp) {
      var composing = false, duaTimer = null;
      var runDuaSearch = function() {
        if (composing) return;
        clearTimeout(duaTimer);
        duaTimer = setTimeout(function() {
          _duaLastTerm = inp.value || "";
          renderDuasGrid(c.querySelector(".dua-cats-grid"), duaCats, _duaLastTerm);
        }, 90);
      };
      inp.addEventListener("compositionstart", function() { composing = true; });
      inp.addEventListener("compositionend", function() { composing = false; runDuaSearch(); });
      inp.addEventListener("input", runDuaSearch);
    }
  });
}

function showDuasInCategory(catName) {
  var c = $("#azkarContent"); if (!c) return;
  ensureIslamicData(function(data) {
    var cat = null;
    for (var i = 0; i < data.length; i++) { if (data[i].category === catName) { cat = data[i]; break; } }
    if (!cat) { renderDuas(); return; }
    var h = '<button class="back-btn" id="duaBackBtn">← عودة للأقسام</button><h3 style="text-align:center;margin:8px 0;font-size:1.1rem;color:var(--accent);">' + escapeHtml(cat.category) + '</h3><div class="azkar-list">';
    cat.array.forEach(function(zk) {
      h += '<div class="zekr-card"><div class="zekr-text dua-text">' + escapeHtml(zk.text) + '</div><div class="zekr-meta"><span>' + (zk.count > 1 ? zk.count + ' مرة' : 'مرة واحدة') + '</span></div></div>';
    });
    h += '</div>';
    c.innerHTML = h;
    var back = $("#duaBackBtn");
    if (back) back.addEventListener("click", function() { renderDuas(); });
  });
}

// ===== Tab: تسبيح =====
var TASBIHAT = [
  { name: "سبحان الله", default: 33 },
  { name: "الحمد لله", default: 33 },
  { name: "الله أكبر", default: 34 },
  { name: "لا إله إلا الله", default: 100 },
  { name: "أستغفر الله", default: 100 },
  { name: "سبحان الله وبحمده", default: 100 },
  { name: "سبحان الله العظيم", default: 100 },
  { name: "لا حول ولا قوة إلا بالله", default: 33 },
  { name: "اللهم صل على محمد", default: 100 },
];

function renderTasbih() {
  var c = $("#azkarContent"); if (!c) return;
  var h = '<div class="tasbih-container"><div class="tasbih-display" id="tasbihDisplay"><div class="tasbih-current" id="tasbihCurrent">' + (TASBIHAT[0].name) + '</div><div class="tasbih-count" id="tasbihCount">0</div><div class="tasbih-target" id="tasbihTarget">' + TASBIHAT[0].default + '</div></div><div class="tasbih-controls"><button class="tasbih-btn tasbih-btn-primary" id="tasbihTap">↺</button></div><div class="tasbih-progress-track" id="tasbihProgressTrack"><div class="tasbih-progress-fill" id="tasbihProgressFill"></div></div><div class="tasbih-presets" id="tasbihPresets">';
  TASBIHAT.forEach(function(t, i) {
    var saved = parseInt(localStorage.getItem("tasbih_" + i) || "0");
    h += '<button class="tasbih-preset-btn' + (i === 0 ? ' active' : '') + '" data-idx="' + i + '"><span class="preset-name">' + t.name + '</span><span class="preset-count">' + saved + '</span></button>';
  });
  h += '</div><button class="tasbih-reset" id="tasbihReset">إعادة تعيين</button></div>';
  c.innerHTML = h;
  var currentIdx = 0, totalCount = 0, savedCounts = [];
  TASBIHAT.forEach(function(_, i) { savedCounts[i] = parseInt(localStorage.getItem("tasbih_" + i) || "0"); });
  totalCount = savedCounts[0];
  function updateTasbihView() {
    var display = $("#tasbihDisplay");
    if (!display) return;
    var t = TASBIHAT[currentIdx];
    $("#tasbihCurrent").textContent = t.name;
    $("#tasbihCount").textContent = totalCount;
    $("#tasbihTarget").textContent = t.default;
    var pct = Math.min(100, (totalCount / t.default) * 100);
    var fill = $("#tasbihProgressFill");
    if (fill) fill.style.width = pct + "%";
    if (totalCount >= t.default) { display.classList.add("complete"); } else { display.classList.remove("complete"); }
    c.querySelectorAll(".tasbih-preset-btn").forEach(function(btn) { btn.classList.toggle("active", parseInt(btn.dataset.idx) === currentIdx); });
  }
  updateTasbihView();
  var tapBtn = $("#tasbihTap");
  if (tapBtn) tapBtn.addEventListener("click", function() {
    totalCount++;
    savedCounts[currentIdx] = totalCount;
    localStorage.setItem("tasbih_" + currentIdx, String(totalCount));
    updateTasbihView();
    c.querySelectorAll(".tasbih-preset-btn")[currentIdx].querySelector(".preset-count").textContent = totalCount;
  });
  var resetBtn = $("#tasbihReset");
  if (resetBtn) resetBtn.addEventListener("click", function() {
    totalCount = 0;
    savedCounts[currentIdx] = 0;
    localStorage.setItem("tasbih_" + currentIdx, "0");
    updateTasbihView();
    c.querySelectorAll(".tasbih-preset-btn")[currentIdx].querySelector(".preset-count").textContent = "0";
  });
  c.querySelectorAll(".tasbih-preset-btn").forEach(function(btn) {
    btn.addEventListener("click", function() {
      currentIdx = parseInt(btn.dataset.idx);
      totalCount = savedCounts[currentIdx];
      updateTasbihView();
    });
  });
  // keyboard/mobile tap (single replaceable handler to avoid duplicate listeners)
  if (window._tasbihKeyHandler) document.removeEventListener("keydown", window._tasbihKeyHandler);
  window._tasbihKeyHandler = function tasbihKey(e) {
    var tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
    if (e.key === " " || e.key === "Enter") {
      var panel = $("#azkarPanel");
      if (panel && panel.classList.contains("open") && $("#tasbihTap")) {
        e.preventDefault();
        $("#tasbihTap").click();
      }
    }
  };
  document.addEventListener("keydown", window._tasbihKeyHandler);
}

// ===== Tab: مناسبات =====
function renderEvents() {
  var c = $("#azkarContent"); if (!c) return;
  var now = new Date();
  var hijri = hijriDate(now);
  var h = '<div class="events-header"><div class="hijri-today"><span class="hijri-date-label">التاريخ الهجري</span><span class="hijri-date-value">' + hijri.day + ' ' + hijri.monthName + ' ' + hijri.year + ' هـ</span></div></div><div class="events-list">';
  HIJRI_EVENTS_FIXED.forEach(function(ev) {
    var evYear = hijri.year;
    var evHijri = { year: evYear, month: ev.month, day: ev.day };
    if (evHijri.month < hijri.month || (evHijri.month === hijri.month && evHijri.day < hijri.day)) evHijri.year++;
    var gDate = hijriToGregorian(evHijri.year, evHijri.month, evHijri.day);
    var diff = Math.ceil((gDate - now) / 86400000);
    var isSoon = diff >= 0 && diff <= 7;
    h += '<div class="event-card' + (isSoon ? ' event-soon' : '') + '"><div class="event-details"><div class="event-name">' + ev.name + '</div><div class="event-date">' + gDate.toLocaleDateString("ar-SA", { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + '</div></div><div class="event-countdown"><div class="event-days">' + diff + '</div><div class="event-label">يوم</div></div></div>';
  });
  h += '</div>';
  c.innerHTML = h;
}

function hijriToGregorian(y, m, d) {
  var jd = Math.floor((11 * y + 3) / 30) + 354 * y + 30 * m - Math.floor((m - 1) / 2) + d + 1948440 - 385;
  var l = jd + 68569;
  var n = Math.floor((4 * l) / 146097);
  l = l - Math.floor((146097 * n + 3) / 4);
  var i = Math.floor((4000 * (l + 1)) / 1461001);
  l = l - Math.floor((1461 * i) / 4) + 31;
  var j = Math.floor((80 * l) / 2447);
  var dg = l - Math.floor((2447 * j) / 80);
  l = Math.floor(j / 11);
  var mg = j + 2 - 12 * l;
  var yg = 100 * (n - 49) + i + l;
  return new Date(yg, mg - 1, dg);
}

// ===== Tab: متتبع =====
function renderTracker() {
  var c = $("#azkarContent"); if (!c) return;
  var tk = todayKey(); if (!S.tracker) S.tracker = {}; if (!S.tracker[tk]) S.tracker[tk] = {};
  var t = S.tracker[tk];
  var prayers = ["الفجر", "الظهر", "العصر", "المغرب", "العشاء"];
  var done = 0; prayers.forEach(function(p) { if (t[p]) done++; });
  var pct = Math.round(done / prayers.length * 100);
  var circ = 138.2, off = circ - (pct / 100) * circ;
  // Fasting & Quran
  var fastKey = "fast_" + tk;
  var quranKey = "quran_" + tk;
  var isFasting = localStorage.getItem(fastKey) === "1";
  var quranPages = parseInt(localStorage.getItem(quranKey) || "0");
  var h = '<div class="tracker-hub"><div class="tracker-progress-wrapper"><div class="tracker-percentage"><h3>' + pct + '%</h3><p>صلوات اليوم: ' + done + ' / ' + prayers.length + '</p></div>';
  h += '<svg class="radial-progress-svg" viewBox="0 0 50 50"><circle class="radial-bg" cx="25" cy="25" r="22"></circle><circle class="radial-bar" cx="25" cy="25" r="22" stroke-dasharray="' + circ + '" stroke-dashoffset="' + off + '"></circle></svg></div>';
  // Fasting row
  h += '<div class="tracker-row"><span>صيام اليوم</span><div class="tracker-options"><button class="tracker-opt-btn' + (isFasting ? ' active' : '') + '" data-fast-toggle="1">صائم</button><button class="tracker-opt-btn' + (!isFasting ? ' active' : '') + '" data-fast-toggle="0">لا</button></div></div>';
  // Quran row
  h += '<div class="tracker-row"><span>قراءة القرآن (صفحات)</span><div class="tracker-quran"><button class="tracker-opt-btn" data-quran-adjust="-1">−</button><span class="quran-pages">' + quranPages + '</span><button class="tracker-opt-btn" data-quran-adjust="1">+</button></div></div>';
  // Prayer grid
  h += '<div class="tracker-grid">';
  prayers.forEach(function(p) {
    var st = t[p] || "";
    h += '<div class="tracker-row"><span>' + p + '</span><div class="tracker-options"><button class="tracker-opt-btn' + (st === "mosque" ? " active" : "") + '" data-status="mosque" data-prayer="' + p + '">المسجد</button><button class="tracker-opt-btn' + (st === "home" ? " active" : "") + '" data-status="home" data-prayer="' + p + '">البيت</button><button class="tracker-opt-btn' + (st === "missed" ? " active" : "") + '" data-status="missed" data-prayer="' + p + '">فائتة</button></div></div>';
  });
  h += '</div></div>';
  c.innerHTML = h;
  c.querySelectorAll(".tracker-opt-btn").forEach(function(b) {
    b.addEventListener("click", function() {
      if (b.dataset.status) {
        var tk2 = todayKey(); if (!S.tracker[tk2]) S.tracker[tk2] = {};
        S.tracker[tk2][b.dataset.prayer] = S.tracker[tk2][b.dataset.prayer] === b.dataset.status ? "" : b.dataset.status;
        localStorage.setItem("prayerTracker", JSON.stringify(S.tracker));
      } else if (b.dataset.fastToggle !== undefined) {
        localStorage.setItem(fastKey, b.dataset.fastToggle === "1" ? "1" : "0");
      } else if (b.dataset.quranAdjust) {
        var qk = "quran_" + todayKey();
        var cur = parseInt(localStorage.getItem(qk) || "0");
        var adj = parseInt(b.dataset.quranAdjust);
        cur = Math.max(0, cur + adj);
        localStorage.setItem(qk, String(cur));
      }
      renderTracker();
    });
  });
}

// ===== Tab: زكاة =====
function renderZakat() {
  var c = $("#azkarContent"); if (!c) return;
  var goldPrice = Math.max(0, parseFloat(localStorage.getItem("zakat_gold") || "0") || 0);
  var silverPrice = Math.max(0, parseFloat(localStorage.getItem("zakat_silver") || "0") || 0);
  var cash = Math.max(0, parseFloat(localStorage.getItem("zakat_cash") || "0") || 0);
  var goldGrams = Math.max(0, parseFloat(localStorage.getItem("zakat_gold_g") || "0") || 0);
  var silverGrams = Math.max(0, parseFloat(localStorage.getItem("zakat_silver_g") || "0") || 0);
  var nisabGold = 85, nisabSilver = 595;
  var goldVal = goldGrams * goldPrice;
  var silverVal = silverGrams * silverPrice;
  var totalWealth = cash + goldVal + silverVal;
  var goldNisab = goldPrice > 0 ? goldPrice * nisabGold : 0;
  var silverNisab = silverPrice > 0 ? silverPrice * nisabSilver : 0;
  var nisab = (goldNisab > 0 && silverNisab > 0) ? Math.min(goldNisab, silverNisab) : (goldNisab || silverNisab);
  var hasNisab = nisab > 0 && totalWealth >= nisab;
  var due = hasNisab ? (totalWealth * 0.025) : 0;
  var h = '<div class="zakat-container"><div class="zakat-field"><label>سعر الذهب (غرام/عملة)</label><input type="number" min="0" step="0.01" class="zakat-input" id="zGoldPrice" value="' + goldPrice + '"></div>';
  h += '<div class="zakat-field"><label>سعر الفضة (غرام/عملة)</label><input type="number" min="0" step="0.01" class="zakat-input" id="zSilverPrice" value="' + silverPrice + '"></div>';
  h += '<div class="zakat-field"><label>النقود (عملة)</label><input type="number" min="0" step="0.01" class="zakat-input" id="zCash" value="' + cash + '"></div>';
  h += '<div class="zakat-field"><label>الذهب (غرام)</label><input type="number" min="0" step="0.1" class="zakat-input" id="zGoldG" value="' + goldGrams + '"></div>';
  h += '<div class="zakat-field"><label>الفضة (غرام)</label><input type="number" min="0" step="0.1" class="zakat-input" id="zSilverG" value="' + silverGrams + '"></div>';
  h += '<div class="zakat-result"><div class="zakat-nisab"><span>النصاب: ' + (nisab > 0 ? nisab.toLocaleString("ar-SA") : "—") + '</span><span class="zakat-nisab-indicator' + (hasNisab ? ' above' : ' below') + '">' + (nisab <= 0 ? 'أدخل سعر الذهب أو الفضة' : (hasNisab ? 'بلغت النصاب' : 'لم تبلغ النصاب')) + '</span></div>';
  h += '<div class="zakat-wealth">إجمالي المال: ' + totalWealth.toLocaleString("ar-SA") + '</div>';
  if (due > 0) h += '<div class="zakat-due">الزكاة المستحقة: <strong>' + due.toFixed(2) + '</strong></div>';
  else h += '<div class="zakat-due none">لا زكاة عليك</div>';
  h += '<button class="zakat-calc-btn" id="zakatCalcBtn">احسب</button></div></div>';
  c.innerHTML = h;
  var calcBtn = $("#zakatCalcBtn");
  if (calcBtn) calcBtn.addEventListener("click", function() {
    var clamp = function(id) { var v = parseFloat($(id).value); return String(Number.isFinite(v) ? Math.max(0, v) : 0); };
    localStorage.setItem("zakat_gold", clamp("#zGoldPrice"));
    localStorage.setItem("zakat_silver", clamp("#zSilverPrice"));
    localStorage.setItem("zakat_cash", clamp("#zCash"));
    localStorage.setItem("zakat_gold_g", clamp("#zGoldG"));
    localStorage.setItem("zakat_silver_g", clamp("#zSilverG"));
    renderZakat();
  });
}

// ===== Theme =====
// «تلقائي» يقرأ تفضيل النظام (Windows / Android / المتصفح) ويتبدّل فور تغيّره.
const _systemDarkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
function resolvedGlassMode() {
  if (S.glassMode === "glass-light" || S.glassMode === "glass-dark") return S.glassMode;
  return (!_systemDarkQuery || _systemDarkQuery.matches) ? "glass-dark" : "glass-light";
}
if (_systemDarkQuery) {
  const _onSystemTheme = () => {
    if (S.glassMode !== "glass-auto") return;
    applyTheme();
    // المُصوِّرات تعيد قراءة لون الخلفية عند تغيّر قائمة المظهر
    const sel = document.getElementById("glassThemeMode");
    if (sel) sel.dispatchEvent(new Event("change"));
  };
  if (_systemDarkQuery.addEventListener) _systemDarkQuery.addEventListener("change", _onSystemTheme);
  else if (_systemDarkQuery.addListener) _systemDarkQuery.addListener(_onSystemTheme);
}
function applyTheme() {
  const _keepOpen = document.body.classList.contains("any-panel-open");
  const _keepModal = document.body.classList.contains("modal-open");
  document.body.className = resolvedGlassMode();
  if (_keepOpen) document.body.classList.add("any-panel-open");
  if (_keepModal) document.body.classList.add("modal-open");
  document.documentElement.style.colorScheme = resolvedGlassMode() === "glass-light" ? "light" : "dark";
  if (S.colorTheme !== "theme-obsidian") document.body.classList.add(S.colorTheme);
  if (S.digitSize >= 180) document.body.classList.add("huge-digits");
  else if (S.digitSize >= 150) document.body.classList.add("large-digits");
  const cd = $("#countdown"); if (cd) cd.className = "countdown " + S.digitStyle + " " + S.digitAnimation;
  document.documentElement.style.setProperty("--digit-size", S.digitSize + "px");
  initBackground();
}

// ===== Settings Panel =====
function setPanelState(panelEl, open) {
  if (!panelEl) return;
  panelEl.classList.toggle("open", open);
  panelEl.classList.toggle("closed", !open);
  panelEl.setAttribute("aria-hidden", open ? "false" : "true");
  panelEl.inert = !open;
}
function openPanel(sel) {
  $$(".azkar-panel, .settings-panel").forEach(function(p) { setPanelState(p, false); });
  var p = $(sel);
  if (p) setPanelState(p, true);
  document.body.classList.add("any-panel-open");
}
function closeAll() {
  $$(".azkar-panel, .settings-panel").forEach(function(p) { setPanelState(p, false); });
  document.body.classList.remove("any-panel-open");
}

function initSettings() {
  const set = (id, val) => { const e = $(id); if (e) e.value = val; };
  const setc = (id, val) => { const e = $(id); if (e) e.checked = val; };
  set("#locationSelector", S.location); set("#calcMethod", S.method); set("#iqamahDuration", S.iqamahMin);
  set("#customLat", S.customLat); set("#customLng", S.customLng); set("#customTZ", S.customTZ);
  set("#glassThemeMode", S.glassMode); set("#digitStyle", S.digitStyle); set("#colorTheme", S.colorTheme);
  set("#digitAnimation", S.digitAnimation); set("#backgroundMode", S.bgMode); set("#digitSize", S.digitSize);
  set("#adhanSound", S.adhanSound); set("#tickSound", S.tickSound);
  setc("#enableSecondsSound", S.enableSeconds); setc("#use24hClock", S.use24h); setc("#enableSpeechPause", S.speechPauseEnabled);
  var stBtn = $("#soundToggle"); if (stBtn) { var so = stBtn.querySelector(".sound-on"); var sf = stBtn.querySelector(".sound-off"); if (so) so.style.display = S.enableSeconds ? "" : "none"; if (sf) sf.style.display = S.enableSeconds ? "none" : ""; }
  if (S.location === "custom") { const f = $("#customLocationFields"); if (f) f.classList.remove("hidden"); }

  const bind = (id, key, doTheme) => { const el = $(id); if (!el) return; el.addEventListener("change", e => { S[key] = e.target.type === "checkbox" ? e.target.checked : (e.target.type === "range" ? parseInt(e.target.value) : e.target.value); saveSettings(); if (doTheme) applyTheme(); if (key === "use24h") buildTimeline(); if (key === "method") fetchTimes(); if (key === "digitStyle" || key === "iqamahMin") updateDisplay(); }); };
  bind("#glassThemeMode", "glassMode", true); bind("#digitStyle", "digitStyle", true);
  bind("#colorTheme", "colorTheme", true); bind("#digitAnimation", "digitAnimation", true);
  bind("#backgroundMode", "bgMode", true);
  bind("#adhanSound", "adhanSound", false); bind("#tickSound", "tickSound", false);
  bind("#enableSecondsSound", "enableSeconds", false); bind("#use24hClock", "use24h", true);
  var speechConfirmSel = $("#speechConfirmSeconds");
  if (speechConfirmSel) {
    speechConfirmSel.value = String(Math.round(getSpeechConfirmMs() / 1000));
    speechConfirmSel.addEventListener("change", function() {
      try { localStorage.setItem("sakina_speech_confirm_ms", String(parseInt(this.value, 10) * 1000)); } catch(e) {}
      if (S.speechPauseEnabled) speechStatus("جاهز — لا تتوقف القراءة إلا إذا استمر الكلام " + this.value + " ثوانٍ متواصلة", "active");
    });
  }
  var speechToggle = $("#enableSpeechPause");
  if (speechToggle) {
    speechToggle.addEventListener("change", function(e) {
      S.speechPauseEnabled = e.target.checked; saveSettings();
      if (e.target.checked) startSpeechMonitor().catch(function(err) { S.speechPauseEnabled=false; speechToggle.checked=false; saveSettings(); speechStatus("تعذر تفعيل الميكروفون: " + (err.message || "يجب منح الإذن"), "warning"); });
      else stopSpeechMonitor();
    });
    if (S.speechPauseEnabled) startSpeechMonitor().catch(function() { S.speechPauseEnabled=false; speechToggle.checked=false; saveSettings(); });
  }
  bind("#calcMethod", "method", false); bind("#iqamahDuration", "iqamahMin", false);

  // ربط إعدادات الفلاتر الصوتية
  const ftog = $("#enableAudioFilters");
  if (ftog) {
    ftog.checked = S.filtersEnabled !== false;
    ftog.addEventListener("change", function(e) {
      S.filtersEnabled = e.target.checked;
      if (_fReady) _applyPreset(S.filterPreset || "spiritual", S.filtersEnabled);
      _updateFilterStatus(); saveSettings();
    });
  }
  const fpre = $("#audioFilterPreset");
  if (fpre) {
    fpre.value = S.filterPreset || "spiritual";
    fpre.addEventListener("change", function(e) {
      S.filterPreset = e.target.value;
      if (_fReady) _applyPreset(S.filterPreset, S.filtersEnabled !== false);
      _updateFilterStatus(); saveSettings();
    });
  }
  const locSel = $("#locationSelector");
  if (locSel) locSel.addEventListener("change", e => { S.location = e.target.value; const f = $("#customLocationFields"); if (f) { if (e.target.value === "custom") f.classList.remove("hidden"); else f.classList.add("hidden"); } saveSettings(); fetchTimes(); });
  ["customLat", "customLng", "customTZ"].forEach(k => {
    const el = $("#" + k);
    if (el) el.addEventListener("change", e => { S[k] = parseFloat(e.target.value) || S[k]; saveSettings(); if (S.location === "custom") fetchTimes(); });
  });
  const ds = $("#digitSize");
  if (ds) ds.addEventListener("input", e => { S.digitSize = parseInt(e.target.value); document.documentElement.style.setProperty("--digit-size", S.digitSize + "px"); saveSettings(); });
}

// ===== Event Listeners =====
function initEvents() {
  // تسجيل أول تفاعل للمستخدم (حل autoplay policy)
  function onFirstInteraction() {
    userHasInteracted = true;
    try { var ac = S.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); S.audioCtx = ac; } catch(e) {}
    if (adhanPending) {
      adhanPending = false;
      playAdhan();
    }
    var preloadAudio = new Audio();
    preloadAudio.preload = "auto";
    preloadAudio.src = ADHAN_SOUNDS[S.adhanSound] || ADHAN_SOUNDS.makkah;
  }
  document.addEventListener("click", onFirstInteraction, { once: true });
  document.addEventListener("keydown", onFirstInteraction, { once: true });
  document.addEventListener("touchstart", onFirstInteraction, { once: true });

  // إخفاء رابط إعدادات ميكروفون Windows على الأنظمة غير Windows
  var isWin = (window.sakinaDesktop && window.sakinaDesktop.platform)
    ? window.sakinaDesktop.platform === "win32"
    : /Windows/i.test(navigator.userAgent || "");
  if (!isWin) document.documentElement.classList.add("not-windows");

  // في Electron: فتح المصحف وخزينة الأدعية في نافذة مستقلة حتى تبقى مؤقتات الأذان فعالة في الرئيسية
  if (window.sakinaDesktop && window.sakinaDesktop.isElectron) {
    ["#mushafReaderToggle", "#duaPageToggle"].forEach(function(sel) {
      var link = $(sel);
      if (link) {
        link.addEventListener("click", function(e) {
          e.preventDefault();
          try { window.open(link.href, "_blank"); } catch (_) {}
        });
      }
    });
  }

  // إغلاق بـ Escape
  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape") {
      closeAll();
      var ap = $("#audioProcessorOverlay");
      if (ap && !ap.classList.contains("hidden")) {
        $("#closeAudioProcessor")?.click();
      }
    }
  });
  const sb = $("#settingsButton"); if (sb) sb.addEventListener("click", () => { const p = $("#settingsPanel"); if (p && p.classList.contains("open")) closeAll(); else openPanel("#settingsPanel"); });
  const cs = $("#closeSettings"); if (cs) cs.addEventListener("click", () => { closeAll(); });

  function isAzkarOpen() {
    var p = $("#azkarPanel");
    return !!(p && p.classList.contains("open"));
  }
  function switchAzkarTab(tab) {
    var c = $("#azkarContent");
    if (c && !AZKAR_CACHE.loaded && (tab === "post-prayer" || tab === "duas")) c.innerHTML = '<div style="text-align:center;padding:40px;color:var(--muted);" class="skeleton"></div>';
    if (tab === "post-prayer") renderAzkar();
    else if (tab === "duas") renderDuas();
    else if (tab === "tasbih") renderTasbih();
    else if (tab === "events") renderEvents();
    else if (tab === "tracker") renderTracker();
    else if (tab === "zakat") renderZakat();
  }
  const at = $("#azkarToggle"); if (at) at.addEventListener("click", () => {
    const p = $("#azkarPanel");
    if (isAzkarOpen()) { closeAll(); }
    else { openPanel("#azkarPanel"); var tab = p?.querySelector(".tab-btn.active")?.dataset?.tab || "post-prayer"; switchAzkarTab(tab); }
  });
  const ca = $("#closeAzkar"); if (ca) ca.addEventListener("click", () => { closeAll(); });
  $$(".tab-btn").forEach(b => b.addEventListener("click", () => {
    $$(".tab-btn").forEach(x => x.classList.remove("active")); b.classList.add("active");
    if (!isAzkarOpen()) { openPanel("#azkarPanel"); }
    switchAzkarTab(b.dataset.tab);
  }));

  

  const st = $("#soundToggle"); if (st) st.addEventListener("click", () => { S.enableSeconds = !S.enableSeconds; const c = $("#enableSecondsSound"); if (c) c.checked = S.enableSeconds; var so = st.querySelector(".sound-on"); var sf = st.querySelector(".sound-off"); if (so) so.style.display = S.enableSeconds ? "" : "none"; if (sf) sf.style.display = S.enableSeconds ? "none" : ""; saveSettings(); });
  const fs = $("#fullscreenButton");
  function isAppFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement || window.__sakinaElectronFullscreen);
  }
  function updateFullscreenButtonState() {
    if (!fs) return;
    var active = isAppFullscreen();
    fs.classList.toggle("active", active);
    var label = active
      ? localizedText("إنهاء ملء الشاشة (F11)", "Exit Fullscreen (F11)")
      : localizedText("تكبير لحجم الشاشة بدون إطار (F11)", "Borderless Fullscreen (F11)");
    fs.title = label;
    fs.setAttribute("aria-label", label);
  }
  function toggleAppFullscreen() {
    if (window.sakinaDesktop && typeof window.sakinaDesktop.toggleFullscreen === "function") {
      window.sakinaDesktop.toggleFullscreen().catch(function() {});
      return;
    }
    if (isAppFullscreen()) {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function() {});
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } else {
      var root = document.documentElement;
      var req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        Promise.resolve(req.call(root)).catch(function() {});
      }
    }
  }
  if (fs) {
    fs.addEventListener("click", toggleAppFullscreen);
    document.addEventListener("fullscreenchange", updateFullscreenButtonState);
    document.addEventListener("webkitfullscreenchange", updateFullscreenButtonState);
    window.addEventListener("sakina-fullscreen-change", updateFullscreenButtonState);
    updateFullscreenButtonState();
  }
  const rb = $("#refreshButton"); if (rb) rb.addEventListener("click", () => { if ($("#statusLine")) $("#statusLine").textContent = "جاري التحديث..."; fetchTimes(); });
}

// ══════════════════════════════════════════
// Islamic Radio Player
// ══════════════════════════════════════════
var _radioAudio = null;
var _radioStationIdx = 0;
var _radioPlaying = false;
var _radioMetaInterval = null;
var _radioVolume = 0.8;
var _radioCategoryFilter = "all";
var FAVORITES_STORAGE_KEY = "sakina_radio_favorites_v1";
var DEFAULT_FAVORITE_STATION_IDS = new Set(["muhammad_faqih","abdulaziz_sheim","r_a_sheim","r_raad_alkurdi","abdulrahman_masad_selected","sherif_mostafa_selected","muaiqly","basit","ajamy","haitham_dukhain","afasy","dua_sudais_khatm","r_athkar_sabah","nasheed_afasy_adfat"]);
var _favoriteStationIds = null;
function getFavoriteStationIds() {
  if (_favoriteStationIds) return _favoriteStationIds;
  try {
    var saved = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || "null");
    if (Array.isArray(saved)) {
      _favoriteStationIds = new Set(saved.map(String));
      // ضمان ظهور الشيخ محمد الفقيه في المفضلة للمستخدمين الحاليين أيضاً
      _favoriteStationIds.add("muhammad_faqih");
    } else {
      _favoriteStationIds = new Set(Array.from(DEFAULT_FAVORITE_STATION_IDS));
    }
  } catch(e) {
    _favoriteStationIds = new Set(Array.from(DEFAULT_FAVORITE_STATION_IDS));
  }
  return _favoriteStationIds;
}
function isFavoriteStation(station) { return !!station && getFavoriteStationIds().has(String(station.id)); }
function saveFavoriteStationIds() { try { localStorage.setItem(FAVORITES_STORAGE_KEY,JSON.stringify(Array.from(getFavoriteStationIds()))); } catch(e) {} }
function toggleFavoriteStation(id) { var f=getFavoriteStationIds(), k=String(id); if(f.has(k)) f.delete(k); else f.add(k); saveFavoriteStationIds(); renderRadioStations($("#radioStationsList")); }

// ─── إيقاف القراءة عند استمرار الكلام (مهلة تأكد 5 ثوانٍ) ثم إعادة التحقق بعد 30 ثانية ───
// الأصوات القصيرة (إشعار، رسالة، نغمة) لا توقف القراءة؛ يلزم كلام متصل طوال مهلة التأكد.
var SPEECH_CONFIRM_DEFAULT_MS = 5000;
var SPEECH_GAP_TOLERANCE_MS = 1200;     // فجوات الصمت القصيرة بين الكلمات لا تصفّر العدّاد
function getSpeechConfirmMs() {
  var v = 0; try { v = parseInt(localStorage.getItem("sakina_speech_confirm_ms"), 10); } catch(e) {}
  return (v >= 2000 && v <= 15000) ? v : SPEECH_CONFIRM_DEFAULT_MS;
}
var _speechTalkStart = 0, _speechTalkLast = 0;
var SPEECH_COOLDOWN_MS = 30 * 1000;     // 30 ثانية
var SPEECH_QUIET_CONFIRM_MS = 3000;     // 3 ثوانٍ من الهدوء الكامل بعد انتهاء المهلة
var _speechContext=null, _speechStream=null, _speechAnalyser=null, _speechData=null, _speechTimer=null;
var _speechVoiceFrames=0, _speechQuietSince=0, _speechPausedRadio=false, _speechPausedAdhkar=false;
var _speechResumeAt=0, _speechManualGraceUntil=0, _speechNoiseFloor=0.006, _speechCalibratingUntil=0;

function speechStatus(text, cls) { var el=$("#speechPauseStatus"); if(el){el.textContent=text;el.className="speech-pause-status"+(cls?" "+cls:"");} }
function speechDiagnostics(text, cls) { var el=$("#speechMicDiagnostics"); if(el){el.textContent="التشخيص: "+text;el.className="speech-mic-diagnostics"+(cls?" "+cls:"");} }

function formatSpeechRemaining(ms) {
  var totalSec = Math.max(0, Math.ceil(ms / 1000));
  var m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  var s = String(totalSec % 60).padStart(2, "0");
  return m + ":" + s;
}

function updateSpeechPauseBanner(visible, messageText) {
  var player = $("#radioPlayer");
  if (!player) return;
  var banner = $("#speechPauseBanner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "speechPauseBanner";
    banner.className = "speech-pause-banner";
    banner.style.display = "none";
    banner.innerHTML =
      '<div class="speech-pause-banner-text" id="speechPauseBannerText"></div>' +
      '<button type="button" class="speech-pause-resume-btn" id="speechPauseResumeBtn">▶ تشغيل الآن</button>';
    player.insertBefore(banner, player.firstChild);
    var resumeBtn = banner.querySelector("#speechPauseResumeBtn");
    if (resumeBtn) {
      resumeBtn.addEventListener("click", function(e) {
        e.stopPropagation();
        resumeFromSpeechPause(true);
      });
    }
  }
  if (!visible) {
    banner.style.display = "none";
    return;
  }
  banner.style.display = "flex";
  var txt = banner.querySelector("#speechPauseBannerText");
  if (txt && messageText) txt.textContent = messageText;
}

function resumeFromSpeechPause(isManual) {
  var wasPausedRadio = _speechPausedRadio;
  var wasPausedAdhkar = _speechPausedAdhkar;
  _speechPausedRadio = false;
  _speechPausedAdhkar = false;
  _speechResumeAt = 0;
  _speechVoiceFrames = 0;
  _speechTalkStart = 0; _speechTalkLast = 0;
  _speechQuietSince = Date.now();
  if (isManual) {
    // مهلة سماح قصيرة عند التشغيل اليدوي حتى لا يتوقف فوراً أثناء ضغطة المستخدم
    _speechManualGraceUntil = Date.now() + 6000;
  }
  updateSpeechPauseBanner(false, "");
  if (wasPausedRadio && _radioAudio) {
    _radioAudio.play().then(function() {
      var st = RADIO_STATIONS[_radioStationIdx];
      if (_radioIsDir && _radioSurahNum >= 1) {
        $("#radioTrackTitle").textContent = "سورة " + (SURAH_NAMES[_radioSurahNum - 1] || _radioSurahNum);
      } else if (st) {
        $("#radioTrackTitle").textContent = "جاري البث...";
      }
      speechStatus(isManual ? "تم استئناف القراءة يدوياً — المراقبة فعالة" : "تم التحقق من الهدوء الكامل واستئناف القراءة تلقائياً", "active");
    }).catch(function() {});
  }
  if (wasPausedAdhkar && _adhkarAudio) {
    _adhkarAudio.play().catch(function() {});
  }
}

function stopSpeechMonitor() {
  if(_speechTimer){clearInterval(_speechTimer);_speechTimer=null;}
  if(_speechStream){_speechStream.getTracks().forEach(function(t){t.stop();});_speechStream=null;}
  if(_speechContext){try{_speechContext.close();}catch(e){}_speechContext=null;}
  _speechAnalyser=null; _speechData=null; _speechVoiceFrames=0; _speechQuietSince=0; _speechResumeAt=0; _speechNoiseFloor=0.006; _speechCalibratingUntil=0; _speechTalkStart=0; _speechTalkLast=0;
  updateSpeechPauseBanner(false, "");
  if(_speechPausedRadio&&_radioAudio){_speechPausedRadio=false;_radioAudio.play().catch(function(){});}
  if(_speechPausedAdhkar&&_adhkarAudio){_speechPausedAdhkar=false;_adhkarAudio.play().catch(function(){});}
  speechStatus("الميزة متوقفة — لا يتم استخدام الميكروفون", ""); speechDiagnostics("متوقف", "");
}

async function startSpeechMonitor() {
  if(!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { speechDiagnostics("واجهة التقاط الميكروفون غير متاحة في هذا السياق", "warning"); throw new Error("الميكروفون غير متاح في سياق التشغيل الحالي"); }
  stopSpeechMonitor();
  try {
    _speechStream=await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
  } catch (err) {
    var permissionMessage = err && err.name === "NotAllowedError" ? "تم رفض صلاحية الميكروفون. فعّل السماح لتطبيقات سطح المكتب من إعدادات خصوصية Windows ثم أعد المحاولة" : (err && err.name === "NotFoundError" ? "لم يتم العثور على ميكروفون متصل" : "تعذر الوصول إلى الميكروفون");
    speechStatus(permissionMessage, "warning"); speechDiagnostics((err && err.name ? err.name+" — "+permissionMessage : permissionMessage), "warning");
    if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
      try { window.open("ms-settings:privacy-microphone", "_blank"); } catch (_) {}
    }
    throw new Error(permissionMessage);
  }
  var track = _speechStream.getAudioTracks()[0];
  speechDiagnostics("تم فتح: " + ((track && track.label) || "جهاز إدخال صوت") + " — معايرة الضجيج", "active");
  _speechContext=new(window.AudioContext||window.webkitAudioContext)();
  if (_speechContext.state === "suspended") await _speechContext.resume();
  var src=_speechContext.createMediaStreamSource(_speechStream);
  _speechAnalyser=_speechContext.createAnalyser(); _speechAnalyser.fftSize=1024; _speechAnalyser.smoothingTimeConstant=0.2;
  _speechData=new Uint8Array(_speechAnalyser.fftSize); src.connect(_speechAnalyser);
  _speechCalibratingUntil=Date.now()+1500;
  speechStatus("جاهز — لا تتوقف القراءة إلا إذا استمر الكلام " + Math.round(getSpeechConfirmMs()/1000) + " ثوانٍ متواصلة", "active");
  _speechTimer=setInterval(function(){
    if(!_speechAnalyser||!_speechData)return;
    if(_speechContext && _speechContext.state === "suspended") { _speechContext.resume().catch(function(){}); }
    _speechAnalyser.getByteTimeDomainData(_speechData);
    var sum=0, peak=0;
    for(var i=0;i<_speechData.length;i++){
      var v=Math.abs((_speechData[i]-128)/128);
      sum+=v*v;
      if(v>peak) peak=v;
    }
    var rms=Math.sqrt(sum/_speechData.length), now=Date.now();
    if(now < _speechCalibratingUntil){
      _speechNoiseFloor = Math.max(0.003, Math.min(0.025, _speechNoiseFloor*0.85 + rms*0.15));
      speechDiagnostics("معايرة الضجيج المحيط — المستوى "+rms.toFixed(3), "active");
      return;
    }
    // تحديث مستوى الضجيج المحيط بهدوء عند الصمت فقط حتى لا يرتفع مع الكلام
    var threshold = Math.max(0.011, Math.min(0.045, _speechNoiseFloor * 2.15));
    var talking = (rms > threshold) || (peak > Math.max(0.045, threshold * 2.6));
    if (!talking) {
      _speechNoiseFloor = Math.max(0.003, Math.min(0.025, _speechNoiseFloor*0.992 + rms*0.008));
    }
    speechDiagnostics("يعمل — الصوت "+rms.toFixed(3)+" / العتبة "+threshold.toFixed(3)+(talking?" — 🗣️ كلام مكتشف":" — هدوء"), talking?"active":"");

    var isRadioActive = _radioPlaying && _radioAudio && !_radioAudio.paused;
    var isAdhkarActive = _adhkarAudio && !_adhkarAudio.paused;

    if (!_speechPausedRadio && !_speechPausedAdhkar) {
      if (now < _speechManualGraceUntil) return;
      var confirmMs = getSpeechConfirmMs();
      if (talking) {
        _speechVoiceFrames = Math.min(10, _speechVoiceFrames + 1);
        _speechQuietSince = 0;
        if (!_speechTalkStart) _speechTalkStart = now;
        _speechTalkLast = now;
      } else {
        _speechVoiceFrames = Math.max(0, _speechVoiceFrames - 1);
        // انتهى الصوت القصير (إشعار/رسالة): نصفّر العدّاد إذا طالت الفجوة
        if (_speechTalkStart && (now - _speechTalkLast) > SPEECH_GAP_TOLERANCE_MS) {
          _speechTalkStart = 0;
        }
      }
      if (_speechTalkStart && (isRadioActive || isAdhkarActive)) {
        var talkedMs = now - _speechTalkStart;
        if (talkedMs < confirmMs) {
          speechStatus("🎧 رصد صوت — جاري التأكد من أنه كلام مستمر (" + Math.ceil((confirmMs - talkedMs) / 1000) + " ث)", "active");
        } else {
          // تأكد استمرار الكلام طوال المهلة: إيقاف القراءة
          if (isRadioActive) { _radioAudio.pause(); _speechPausedRadio = true; }
          if (isAdhkarActive) { _adhkarAudio.pause(); _speechPausedAdhkar = true; }
          _speechTalkStart = 0; _speechTalkLast = 0; _speechVoiceFrames = 0;
          _speechResumeAt = now + SPEECH_COOLDOWN_MS;
          _speechQuietSince = 0;
          var msg = "⏸ توقفت القراءة بسبب كلام مستمر — يمكنك تشغيلها الآن أو انتظار الهدوء الكامل بعد (00:30)";
          speechStatus(msg, "warning");
          updateSpeechPauseBanner(true, msg);
          if ($("#radioTrackTitle")) $("#radioTrackTitle").textContent = msg;
        }
      } else if (!talking && !_speechTalkStart) {
        speechStatus("جاهز — لا تتوقف القراءة إلا إذا استمر الكلام " + Math.round(confirmMs/1000) + " ثوانٍ متواصلة", "active");
      }
    } else {
      // أثناء التوقف بسبب الكلام: متابعة العد التنازلي لمدة 30 ثانية ثم التحقق من الهدوء الكامل
      if (talking) {
        _speechQuietSince = 0;
      } else if (!_speechQuietSince) {
        _speechQuietSince = now;
      }
      var remainingMs = _speechResumeAt - now;
      if (remainingMs > 0) {
        var timerStr = formatSpeechRemaining(remainingMs);
        var waitMsg = "⏸ توقفت القراءة بسبب الكلام — يمكنك تشغيلها إذا أردت أو انتظار الهدوء الكامل بعد (" + timerStr + ")";
        speechStatus(waitMsg, "warning");
        updateSpeechPauseBanner(true, waitMsg);
        if ($("#radioTrackTitle")) $("#radioTrackTitle").textContent = waitMsg;
      } else {
        // انتهت مهلة الـ 30 ثانية: تحقق من الهدوء الكامل (3 ثوانٍ متواصلة من الهدوء)
        var quietElapsed = _speechQuietSince ? (now - _speechQuietSince) : 0;
        if (!talking && quietElapsed >= SPEECH_QUIET_CONFIRM_MS) {
          resumeFromSpeechPause(false);
        } else {
          var checkMsg = "⏸ انتهت مهلة 30 ثانية — بانتظار الهدوء الكامل لاستئناف القراءة تلقائياً (أو اضغط تشغيل الآن)";
          speechStatus(checkMsg, "warning");
          updateSpeechPauseBanner(true, checkMsg);
          if ($("#radioTrackTitle")) $("#radioTrackTitle").textContent = checkMsg;
        }
      }
    }
  }, 120);
}

function normalizeRadioUrl(url) {
  // النطاق الأساسي يدعم البث، بينما نطاق backup القديم يعيد 500 حالياً.
  return String(url || "").replace(/^https:\/\/backup\.qurango\.net/i, "https://qurango.net");
}

var RADIO_CATALOG_CACHE_KEY = "athany_radio_catalog_v2";
var RADIO_CATALOG_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function radioCatalogKey(url) {
  return normalizeRadioUrl(url).replace(/\/+$/, "").toLowerCase();
}

// دمج البيانات الرسمية مع القائمة المدمجة، وتحديث بيانات المصحف الموجود
// بدل إضافة عنصر مكرر عند اختلاف الاسم أو وجود مسار قديم في القائمة المحلية.
function mergeRadioCatalog(entries) {
  var byUrl = new Map();
  var byCleanName = new Map();
  RADIO_STATIONS.forEach(function(station) {
    var key = radioCatalogKey(station.url);
    if (key) byUrl.set(key, station);
    if (stationCategory(station) === "mushaf") {
      var cname = stationListTitle(station);
      if (cname && !byCleanName.has(cname)) byCleanName.set(cname, station);
    }
  });
  (entries || []).forEach(function(entry) {
    var normalizedUrl = normalizeRadioUrl(entry.url);
    var key = radioCatalogKey(normalizedUrl);
    if (!key || !/^https?:\/\//i.test(normalizedUrl)) return;
    var existing = byUrl.get(key);
    if (!existing && entry.reciterCleanName) {
      existing = byCleanName.get(entry.reciterCleanName);
    }
    if (existing) {
      if (entry.surahTotal) existing.surahTotal = entry.surahTotal;
      if (Array.isArray(entry.surahList) && entry.surahList.length) existing.surahList = entry.surahList;
      if (entry.nameEn) existing.nameEn = entry.nameEn;
      if (entry.genreEn) existing.genreEn = entry.genreEn;
      existing.url = normalizedUrl;
    } else if (!entry.partialOnlyUpdate) {
      entry.url = normalizedUrl;
      RADIO_STATIONS.push(entry);
      byUrl.set(key, entry);
    }
  });
}

function saveRadioCatalog(kind, entries) {
  try {
    var saved = JSON.parse(localStorage.getItem(RADIO_CATALOG_CACHE_KEY) || "{}");
    saved[kind] = entries;
    saved.updatedAt = Date.now();
    localStorage.setItem(RADIO_CATALOG_CACHE_KEY, JSON.stringify(saved));
  } catch (e) {}
}

function restoreRadioCatalog() {
  try {
    var saved = JSON.parse(localStorage.getItem(RADIO_CATALOG_CACHE_KEY) || "null");
    if (!saved || !saved.updatedAt || Date.now() - saved.updatedAt > RADIO_CATALOG_MAX_AGE_MS) return;
    mergeRadioCatalog(saved.radios || []);
    mergeRadioCatalog(saved.reciters || []);
  } catch (e) {}
}

// ─── حزم التلاوات المحلية الاختيارية ───
var RECITER_PACKAGES_KEY = "sakina_reciter_packages_v1";
var _activePackageDownloads = {};
function packageId(st) { return "pkg_" + getCacheFilename(st.url, 1).replace(/_001\.mp3$/, ""); }
function packageStatusLabel(st) {
  var pid = packageId(st);
  if (_activePackageDownloads[pid] !== undefined) return _activePackageDownloads[pid] + "%";
  try { var p=JSON.parse(localStorage.getItem(RECITER_PACKAGES_KEY)||"{}")[pid]; if(p && p.status === "ready") return "محلياً ✓"; if(p && p.status === "downloading") return p.progress + "%"; } catch(e) {}
  return "تنزيل";
}
function updatePackageButtonUI(pid, text, disabled, title) {
  document.querySelectorAll('.station-package[data-pkg-id="' + pid + '"]').forEach(function(btn) {
    if (text !== undefined) btn.textContent = text;
    if (disabled !== undefined) { btn.disabled = disabled; btn.dataset.busy = disabled ? "1" : "0"; }
    if (title !== undefined) btn.title = title;
  });
}
function savePackageState(st, state) { try { var all=JSON.parse(localStorage.getItem(RECITER_PACKAGES_KEY)||"{}"); all[packageId(st)]=state; localStorage.setItem(RECITER_PACKAGES_KEY,JSON.stringify(all)); } catch(e) {} }
async function waitForCachedFile(name, timeoutMs) {
  var end=Date.now()+(timeoutMs||90000);
  while(Date.now()<end){
    try { var r=await fetch(SERVER+"/download-status?url=cache&name="+encodeURIComponent(name)); var d=await r.json(); if(d.status === "cached") return { ok: true }; if(d.status === "error") return { ok: false, error: d.error || "" }; } catch(e) {}
    await new Promise(function(resolve){setTimeout(resolve,350);});
  }
  return { ok: false, error: "" };
}
async function downloadReciterPackage(st, button) {
  if(!st || !st.url || !normalizeRadioUrl(st.url).endsWith("/")) return;
  var pid = packageId(st);
  if(_activePackageDownloads[pid] !== undefined || (button && button.dataset.busy === "1")) return;
  _activePackageDownloads[pid] = 0;
  updatePackageButtonUI(pid, "0%", true);
  var surahs = getStationSurahList(st);
  var total = surahs.length || 114, base = normalizeRadioUrl(st.url), done = 0;
  savePackageState(st,{status:"downloading",progress:0,updatedAt:Date.now()});
  try {
    for(var idx=0; idx<surahs.length; idx++){
      var n = surahs[idx];
      var source=base+(st.zeroPad===false?n:String(n).padStart(3,"0"))+".mp3";
      var name=getCacheFilename(base,n);
      var exists=await checkLocalCache(name);
      if(!exists){
        var response=await fetch(SERVER+"/cache-audio?url="+encodeURIComponent(source)+"&name="+encodeURIComponent(name),{method:"POST"});
        if(!response.ok && response.status!==202) throw new Error("تعذر بدء تنزيل السورة "+n);
        var res = await waitForCachedFile(name,120000);
        if(!res.ok) throw new Error(res.error ? ("تعذر تنزيل السورة "+n+": "+res.error) : ("انتهت مهلة تنزيل السورة "+n));
      }
      done++; var pct=Math.round(done/total*100);
      _activePackageDownloads[pid] = pct;
      updatePackageButtonUI(pid, pct+"%", true);
      savePackageState(st,{status:"downloading",progress:pct,updatedAt:Date.now()});
    }
    delete _activePackageDownloads[pid];
    savePackageState(st,{status:"ready",progress:100,updatedAt:Date.now()});
    updatePackageButtonUI(pid, "محلياً ✓", false);
    if(st.id===RADIO_STATIONS[_radioStationIdx].id && _radioPlaying) radioPlay(true);
  } catch(err) {
    delete _activePackageDownloads[pid];
    savePackageState(st,{status:"error",progress:Math.round(done/total*100),message:err.message,updatedAt:Date.now()});
    updatePackageButtonUI(pid, "إعادة المحاولة", false, err.message);
    var tt=$("#radioTrackTitle"); if(tt && !_radioPlaying) tt.textContent=err.message;
  }
}

async function fetchOfficialJson(endpoint, remoteUrl) {
  var response = await fetch(endpoint, { headers: { Accept: "application/json" } });
  // يسمح هذا بالعمل مع نسخة خادم قديمة أثناء التحديث التدريجي، مع إبقاء
  // المسار المحلي هو الخيار الأول في النسخة الحديثة.
  if (!response.ok && remoteUrl) {
    response = await fetch(PROXY + encodeURIComponent(remoteUrl));
  }
  return response;
}

// توحيد النص العربي للبحث: بلا تشكيل ولا تطويل، والهمزات والألف المقصورة والتاء المربوطة موحدة،
// فيجد «احمد العجمى» القارئَ «أَحمد العجمي»، و«عفاسي» يجد «العفاسي».
function normalizeSearchText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderRadioStations(list, filterText) {
  if (!list) return;
  var searchBox = list.querySelector(".radio-search");
  if (!searchBox) {
    searchBox = document.createElement("input");
    searchBox.type = "search";
    searchBox.placeholder = localizedText("🔍 ابحث عن قارئ، إذاعة، دعاء، ذكر أو نشيد...", "🔍 Search reciters, radio, duas, adhkar, or nasheeds...");
    searchBox.className = "radio-search";
    searchBox.setAttribute("aria-label", localizedText("البحث في القراء والإذاعات والأدعية والأذكار والأناشيد", "Search reciters, live stations, duas, adhkar, and nasheeds"));
    searchBox.dir = sakinaLanguage() === "en" ? "ltr" : "rtl";
    searchBox.autocomplete = "off";
    // البحث: حقل الإدخال يبقى في مكانه أثناء إعادة رسم النتائج، فلا حاجة لإعادة التركيز أو تحريك المؤشر
    // (تحريك المؤشر أثناء «التركيب» في لوحات مفاتيح أندرويد العربية كان يفسد الكتابة ويضيع الحروف).
    var searchTimer = null, composing = false;
    var runSearch = function() { if (composing) return; clearTimeout(searchTimer); searchTimer = setTimeout(function() { renderRadioStations(list); }, 120); };
    searchBox.addEventListener("compositionstart", function() { composing = true; });
    searchBox.addEventListener("compositionend", function() { composing = false; runSearch(); });
    searchBox.addEventListener("input", runSearch);
    searchBox.addEventListener("search", runSearch);
    searchBox.addEventListener("keydown", function(e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); searchBox.blur(); } });
  }
  searchBox.placeholder = localizedText("🔍 ابحث عن قارئ، إذاعة، دعاء، ذكر أو نشيد...", "🔍 Search reciters, radio, duas, adhkar, or nasheeds...");
  searchBox.setAttribute("aria-label", localizedText("البحث في القراء والإذاعات والأدعية والأذكار والأناشيد", "Search reciters, live stations, duas, adhkar, and nasheeds"));
  searchBox.dir = sakinaLanguage() === "en" ? "ltr" : "rtl";
  if (filterText !== undefined) searchBox.value = filterText;

  var tabsBar = list.querySelector(".radio-filter-tabs");
  if (!tabsBar) {
    tabsBar = document.createElement("div");
    tabsBar.className = "radio-filter-tabs";
  }
  var categories = [
    { id: "all", label: localizedText("الكل", "All") },
    { id: "fav", label: localizedText("المفضلة ♥", "Favorites ♥") },
    { id: "mushaf", label: localizedText("القراء 🎙️", "Reciters 🎙️") },
    { id: "radio", label: localizedText("الإذاعات 📻", "Radios 📻") },
    { id: "dua_adhkar", label: localizedText("أدعية وأذكار 🤲", "Duas & Adhkar 🤲") },
    { id: "nasheed", label: localizedText("أناشيد 🌙", "Nasheeds 🌙") },
  ];
  tabsBar.innerHTML = "";
  categories.forEach(function(cat) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "radio-filter-tab" + (_radioCategoryFilter === cat.id ? " active" : "");
    b.textContent = cat.label;
    b.addEventListener("click", function(e) {
      e.stopPropagation();
      _radioCategoryFilter = cat.id;
      renderRadioStations(list);
    });
    tabsBar.appendChild(b);
  });

  var queryWords = normalizeSearchText(searchBox.value).split(" ").filter(Boolean);
  // احذف النتائج فقط مع إبقاء حقل البحث وشريط التبويبات في مكانهما.
  Array.from(list.children).forEach(function(child) {
    if (child !== searchBox && child !== tabsBar) child.remove();
  });
  if (searchBox.parentNode !== list) list.prepend(searchBox);
  if (tabsBar.parentNode !== list) searchBox.insertAdjacentElement("afterend", tabsBar);

  var orderedStations = RADIO_STATIONS.map(function(st,i){return {station:st,index:i};});
  orderedStations.sort(function(a,b){return (isFavoriteStation(b.station)?1:0)-(isFavoriteStation(a.station)?1:0)||a.index-b.index;});
  orderedStations.forEach(function(entry) {
    var st=entry.station, i=entry.index;
    if (_radioCategoryFilter === "fav" && !isFavoriteStation(st)) return;
    if (_radioCategoryFilter !== "all" && _radioCategoryFilter !== "fav" && stationCategory(st) !== _radioCategoryFilter) return;
    var haystack = normalizeSearchText([st.name, stationListTitle(st), st.nameEn, st.name_en, st.genre, st.genreEn, st.source].filter(Boolean).join(" "));
    // كل كلمة من البحث يجب أن تظهر (بأي ترتيب): «العجمي احمد» تجد «أحمد بن علي العجمي»
    if (queryWords.length && !queryWords.every(function(w) { return haystack.indexOf(w) !== -1; })) return;
    var item=document.createElement("div"); item.className="radio-station-item"+(i===_radioStationIdx?" active":"")+(isFavoriteStation(st)?" is-favorite":""); item.dataset.idx=String(i); item.setAttribute("role","option");
    var cleanTitle = stationListTitle(st);
    var subGenre = stationDisplayGenre(st);
    item.title = stationDisplayName(st) + (subGenre ? " — " + subGenre : "");
    item.innerHTML='<span class="station-icon">'+(st.icon||"📻")+'</span><div class="station-info"><div class="station-name"></div><div class="station-genre"></div></div>'+(st.url && normalizeRadioUrl(st.url).endsWith("/")?'<button class="station-package" type="button" title="تنزيل الحزمة للعمل دون اتصال">تنزيل</button>':'')+'<button class="station-favorite" type="button"></button>';
    item.querySelector(".station-name").textContent = cleanTitle;
    item.querySelector(".station-genre").textContent = subGenre;
    var fb=item.querySelector(".station-favorite"), fav=isFavoriteStation(st); fb.textContent=fav?"♥":"♡"; fb.title=fav?localizedText("إزالة من المفضلة","Remove from favorites"):localizedText("إضافة إلى المفضلة","Add to favorites"); fb.setAttribute("aria-label",fb.title);
    var pkg=item.querySelector(".station-package"); if(pkg){ var pkgKey = packageId(st); pkg.dataset.pkgId = pkgKey; pkg.textContent=packageStatusLabel(st); if(_activePackageDownloads[pkgKey]!==undefined){pkg.disabled=true;pkg.dataset.busy="1";} pkg.addEventListener("click",function(e){e.stopPropagation();downloadReciterPackage(st,pkg);}); }
    list.appendChild(item);
  });
  if (!list.querySelector(".radio-station-item")) {
    var empty = document.createElement("div");
    empty.className = "radio-empty-state";
    empty.textContent = localizedText("لا توجد نتائج مطابقة في هذا التصنيف", "No matching results in this category");
    list.appendChild(empty);
  }
}

async function loadOfficialReciters() {
  try {
    var response = await fetchOfficialJson("/api/reciters", "https://www.mp3quran.net/api/v3/reciters?language=ar");
    if (!response.ok) throw new Error("HTTP " + response.status);
    var payload = await response.json();
    var englishByReciter = new Map();
    try {
      var englishResponse = await fetchOfficialJson("/api/reciters?lang=en", "https://www.mp3quran.net/api/v3/reciters?language=eng");
      if (englishResponse.ok) {
        var englishPayload = await englishResponse.json();
        (englishPayload.reciters || []).forEach(function(reciter) {
          var moshafById = new Map();
          (reciter.moshaf || []).forEach(function(moshaf) { moshafById.set(String(moshaf.id), moshaf); });
          englishByReciter.set(String(reciter.id), { name: reciter.name, moshafById: moshafById });
        });
      }
    } catch (e) { console.warn("English reciter names unavailable:", e); }
    var additions = [];
    (payload.reciters || []).forEach(function(reciter) {
      var englishReciter = englishByReciter.get(String(reciter.id));
      (reciter.moshaf || []).forEach(function(moshaf) {
        if (!moshaf.server) return;
        var total = Number(moshaf.surah_total) || 0;
        var parsedSurahList = String(moshaf.surah_list || "").split(",").map(Number).filter(Boolean);
        if (total < 1) return;
        var englishMoshaf = englishReciter && englishReciter.moshafById.get(String(moshaf.id));
        var sourceEnglishName = englishReciter && englishReciter.name;
        var reciterEnglishName = sourceEnglishName && !/[\u0600-\u06FF]/.test(sourceEnglishName) ? sourceEnglishName : romanizeArabicName(reciter.name);
        var sourceMoshafName = englishMoshaf && englishMoshaf.name;
        var moshafEnglishName = sourceMoshafName && !/[\u0600-\u06FF]/.test(sourceMoshafName) ? sourceMoshafName : "Complete Quran";
        additions.push({
          id: "mp3quran_" + reciter.id + "_" + moshaf.id,
          reciterCleanName: String(reciter.name || "").trim(),
          partialOnlyUpdate: total < 114,
          name: (total === 114 ? "المصحف كاملاً - " : "تلاوات - ") + reciter.name + " (" + moshaf.name + ")",
          nameEn: (total === 114 ? "Complete Quran — " : "Recitations — ") + reciterEnglishName + " (" + moshafEnglishName + ")",
          url: normalizeRadioUrl(moshaf.server),
          genre: (total === 114 ? "المصحف كاملاً · " : ("تلاوات متوفرة (" + total + " سورة) · ")) + (moshaf.name || "تلاوة مرتلة"),
          genreEn: (total === 114 ? "Complete Quran" : ("Available (" + total + " Surahs)")) + " · Official source",
          icon: "🎙️", source: "MP3Quran", surahTotal: total,
          surahList: parsedSurahList,
        });
      });
    });
    if (!additions.length) return;
    saveRadioCatalog("reciters", additions);
    mergeRadioCatalog(additions);
    renderRadioStations($("#radioStationsList"));
    var status = $("#radioTrackTitle");
    if (status && !_radioPlaying && !_speechPausedRadio) status.textContent = localizedText("تم تحديث قائمة القراء والمصاحف الرسمية", "Official reciter catalog updated");
  } catch (error) {
    console.warn("تعذر تحديث قائمة القراء:", error);
  }
}

async function loadOfficialRadios() {
  try {
    var response = await fetchOfficialJson("/api/radios", "https://www.mp3quran.net/api/v3/radios?language=ar");
    if (!response.ok) throw new Error("HTTP " + response.status);
    var payload = await response.json();
    var additions = [];
    (payload.radios || []).forEach(function(radio) {
      var streamUrl = normalizeRadioUrl(radio.url);
      if (!streamUrl) return;
      additions.push({
        id: "mp3quran_radio_" + radio.id,
        name: radio.name || "إذاعة قرآن",
        url: streamUrl,
        genre: "إذاعة قرآن · مصدر رسمي",
        icon: "📻",
        source: "MP3Quran",
      });
    });
    if (!additions.length) return;
    saveRadioCatalog("radios", additions);
    mergeRadioCatalog(additions);
    renderRadioStations($("#radioStationsList"));
  } catch (error) {
    console.warn("تعذر تحديث قائمة الإذاعات:", error);
  }
}

function initRadioPlayer() {
  var list = $("#radioStationsList");
  if (!list) return;
  try {
    var rs = localStorage.getItem("radioState");
    if (rs) {
      var p = JSON.parse(rs);
      if (p.stationId) {
        var foundIdx = RADIO_STATIONS.findIndex(function(x) { return x.id === p.stationId; });
        if (foundIdx >= 0) _radioStationIdx = foundIdx;
      } else if (typeof p.idx === "number" && Number.isFinite(p.idx) && p.idx >= 0 && p.idx < RADIO_STATIONS.length) {
        _radioStationIdx = p.idx;
      }
      if (typeof p.vol === "number" && Number.isFinite(p.vol)) _radioVolume = Math.max(0, Math.min(1, p.vol));
    }
  } catch(e) {}
  if (!Number.isFinite(_radioStationIdx) || _radioStationIdx < 0 || _radioStationIdx >= RADIO_STATIONS.length) _radioStationIdx = 0;
  renderRadioStations(list);
  var playBtn = $("#radioPlayBtn");
  if (playBtn) playBtn.addEventListener("click", function() {
    // استيقاظ السياق الصوتي أثناء النقرة (مطلوب لسياسة التشغيل التلقائي)
    try { var ac = S.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); S.audioCtx = ac; } catch(e) {}
    if (_speechPausedRadio) {
      resumeFromSpeechPause(true);
      return;
    }
    if (_radioPlaying) { radioStop(); } else { radioPlay(); }
  });
  var vol = $("#radioVolume");
  if (vol) {
    vol.value = Math.round(_radioVolume * 100);
    vol.addEventListener("input", function() { _radioVolume = parseInt(vol.value) / 100; if (_radioAudio) _radioAudio.volume = _radioVolume * 0.8; saveRadioState(); });
  }
  var toggle = $("#radioListToggle");
  var overlay = document.createElement("div");
  overlay.id = "radioListOverlay";
  overlay.style.cssText = "display:none;position:fixed;top:0;left:0;width:100%;height:100%;z-index:9998;background:rgba(0,0,0,0.3);";
  document.body.appendChild(overlay);
  document.body.appendChild(list);
  function openRadioList() {
    var rect = toggle.getBoundingClientRect();
    var listW = Math.min(430, Math.max(300, window.innerWidth - 16));
    var maxH = Math.min(window.innerHeight * 0.68, 520);
    list.style.position = "fixed";
    list.style.zIndex = "9999";
    list.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - listW - 8)) + "px";
    list.style.top = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - maxH - 8)) + "px";
    list.style.maxHeight = maxH + "px";
    list.style.width = listW + "px";
    list.style.display = "flex";
    overlay.style.display = "block";
    var activeItem = list.querySelector(".radio-station-item.active");
    if (activeItem) {
      setTimeout(function() { try { activeItem.scrollIntoView({ block: "nearest" }); } catch (_) {} }, 30);
    }
  }
  function closeRadioList() {
    list.style.display = "none";
    overlay.style.display = "none";
  }
  if (toggle) {
    toggle.addEventListener("click", function(e) {
      e.stopPropagation();
      var isOpen = list.style.display === "flex";
      if (isOpen) { closeRadioList(); } else { openRadioList(); }
    });
  }
  overlay.addEventListener("click", closeRadioList);
  list.addEventListener("click", function(e) {
    e.stopPropagation();
  });
  list.addEventListener("click", function(e) {
    var fb=e.target.closest(".station-favorite");
    if(fb){e.stopPropagation();var fi=fb.closest(".radio-station-item"),fs=fi&&RADIO_STATIONS[parseInt(fi.dataset.idx,10)];if(fs)toggleFavoriteStation(fs.id);return;}
    var el = e.target.closest(".radio-station-item");
    if (!el) return;
    // استيقاظ السياق الصوتي أثناء النقرة
    try { var ac = S.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); S.audioCtx = ac; } catch(e) {}
    var idx = parseInt(el.dataset.idx, 10);
    if (!Number.isFinite(idx) || !RADIO_STATIONS[idx]) return;
    if (RADIO_STATIONS[idx].unavailable || !RADIO_STATIONS[idx].url) { $("#radioTrackTitle").textContent = localizedText("لا توجد حزمة محلية متاحة لهذا القارئ حالياً", "No local package is currently available for this reciter"); closeRadioList(); return; }
    if (idx === _radioStationIdx && _radioPlaying) return;
    _radioStationIdx = idx;
    saveRadioState();
    list.querySelectorAll(".radio-station-item").forEach(function(x) { x.classList.remove("active"); });
    el.classList.add("active");
    radioStop();
    radioPlay();
    closeRadioList();
  });
  updateRadioDisplay();
  // أحداث التنقل بين السور
  var surahSel = $("#radioSurahSelect");
  if (surahSel) surahSel.addEventListener("change", function() {
    var num = parseInt(this.value, 10);
    if (num > 0 && num <= 114) radioGoToSurah(num);
  });
  var prevBtn = $("#radioPrevSurah");
  if (prevBtn) prevBtn.addEventListener("click", function(e) {
    e.stopPropagation();
    radioPrevSurah();
  });
  var nextBtn = $("#radioNextSurah");
  if (nextBtn) nextBtn.addEventListener("click", function(e) {
    e.stopPropagation();
    radioNextSurah();
  });
  var repeatChk = $("#radioRepeatSurah");
  var repeatWrap = $("#radioRepeatToggleWrap");
  if (repeatChk) {
    repeatChk.checked = _radioRepeatSurah;
    if (repeatWrap) repeatWrap.classList.toggle("active", _radioRepeatSurah);
    repeatChk.addEventListener("change", function() {
      _radioRepeatSurah = !!repeatChk.checked;
      try { localStorage.setItem("sakina_repeat_surah", _radioRepeatSurah ? "1" : "0"); } catch(e) {}
      if (repeatWrap) repeatWrap.classList.toggle("active", _radioRepeatSurah);
      radioUpdateSurahLabel();
      if (_radioPlaying && _radioIsDir && _radioSurahNum >= 1) {
        var sName = SURAH_NAMES[_radioSurahNum - 1] || _radioSurahNum;
        $("#radioTrackTitle").textContent = _radioRepeatSurah
          ? ("سورة " + sName + " — 🔁 تكرار السورة مفعّل")
          : ("سورة " + sName);
      }
    });
  }
}

var _radioSurahNum = 1;
var _radioBaseUrl = "";
var _radioIsDir = false;
var _radioRepeatSurah = false;
try { _radioRepeatSurah = localStorage.getItem("sakina_repeat_surah") === "1"; } catch(e) {}

// ===== اختيار السور المطلوب سماعها (قائمة تشغيل لكل قارئ) =====
var SURAH_SELECTION_KEY = "sakina_surah_selection_v1";
var _radioRepeatList = false;
try { _radioRepeatList = localStorage.getItem("sakina_repeat_list") === "1"; } catch(e) {}

function surahSelectionKey(st) { try { return packageId(st); } catch(e) { return String(st && st.id || "x"); } }
function getSurahSelection(st) {
  try {
    var all = JSON.parse(localStorage.getItem(SURAH_SELECTION_KEY) || "{}");
    var arr = all[surahSelectionKey(st)];
    return Array.isArray(arr) ? arr.map(Number).filter(Boolean) : [];
  } catch(e) { return []; }
}
function saveSurahSelection(st, arr) {
  try {
    var all = JSON.parse(localStorage.getItem(SURAH_SELECTION_KEY) || "{}");
    if (arr && arr.length) all[surahSelectionKey(st)] = arr; else delete all[surahSelectionKey(st)];
    localStorage.setItem(SURAH_SELECTION_KEY, JSON.stringify(all));
  } catch(e) {}
}
// القائمة الفعالة: السور المحددة (المتاحة للقارئ) أو كل سور القارئ عند عدم التحديد
function getActiveSurahList(st) {
  var allowed = getStationSurahList(st);
  var sel = getSurahSelection(st).filter(function(n) { return allowed.indexOf(n) !== -1; });
  if (!sel.length) return allowed;
  return allowed.filter(function(n) { return sel.indexOf(n) !== -1; });
}
function hasSurahSelection(st) {
  var allowed = getStationSurahList(st);
  return getSurahSelection(st).some(function(n) { return allowed.indexOf(n) !== -1; });
}
// السورة التالية/السابقة داخل القائمة الفعالة (حتى لو كانت الحالية خارجها). null = انتهت القائمة بدون لفّ
function stepInList(list, cur, dir, wrap) {
  if (!list.length) return null;
  var pos = list.indexOf(cur);
  if (pos === -1) {
    if (dir > 0) { var nx = list.find(function(n) { return n > cur; }); return nx !== undefined ? nx : (wrap ? list[0] : null); }
    var pv = list.slice().reverse().find(function(n) { return n < cur; }); return pv !== undefined ? pv : (wrap ? list[list.length - 1] : null);
  }
  var np = pos + dir;
  if (np >= 0 && np < list.length) return list[np];
  return wrap ? list[(np + list.length) % list.length] : null;
}

function radioUpdatePickerButton() {
  var b = $("#radioSurahPickerBtn"); if (!b) return;
  var st = RADIO_STATIONS[_radioStationIdx];
  var n = st ? getSurahSelection(st).filter(function(x){ return getStationSurahList(st).indexOf(x) !== -1; }).length : 0;
  b.textContent = n ? ("☑ السور المختارة (" + n + ")") : "☑ اختيار السور";
  b.classList.toggle("active", n > 0);
}

function radioBuildSurahPicker() {
  var st = RADIO_STATIONS[_radioStationIdx];
  var box = $("#radioSurahPicker"); if (!box || !st) return;
  var allowed = getStationSurahList(st);
  var sel = new Set(getSurahSelection(st));
  var grid = box.querySelector(".surah-picker-grid");
  grid.innerHTML = "";
  allowed.forEach(function(n) {
    var lab = document.createElement("label");
    lab.className = "surah-picker-item" + (sel.has(n) ? " checked" : "");
    lab.dataset.n = n;
    var cb = document.createElement("input"); cb.type = "checkbox"; cb.value = n; cb.checked = sel.has(n);
    var sp = document.createElement("span"); sp.textContent = n + ". " + (SURAH_NAMES[n - 1] || n);
    lab.appendChild(cb); lab.appendChild(sp); grid.appendChild(lab);
  });
  radioPickerCount();
}
function radioPickerCount() {
  var box = $("#radioSurahPicker"); if (!box) return;
  var c = box.querySelectorAll(".surah-picker-grid input:checked").length;
  var el = box.querySelector(".surah-picker-count"); if (el) el.textContent = c ? ("المحدد: " + c + " سورة") : "لا تحديد — تُشغَّل كل السور";
}
function radioPickerCommit() {
  var st = RADIO_STATIONS[_radioStationIdx]; var box = $("#radioSurahPicker"); if (!st || !box) return;
  var arr = Array.prototype.map.call(box.querySelectorAll(".surah-picker-grid input:checked"), function(i){ return parseInt(i.value, 10); });
  saveSurahSelection(st, arr);
  radioPickerCount(); radioUpdatePickerButton(); radioUpdateSurahLabel();
}
function initSurahPicker() {
  var nav = $("#radioSurahNav"); if (!nav || $("#radioSurahPicker")) return;
  var box = document.createElement("div");
  box.id = "radioSurahPicker"; box.className = "surah-picker"; box.style.display = "none";
  box.innerHTML =
    '<div class="surah-picker-head"><strong>اختر السور التي تريد سماعها</strong><span class="surah-picker-count"></span></div>' +
    '<div class="surah-picker-tools">' +
      '<input type="search" class="surah-picker-search" placeholder="🔍 بحث عن سورة" aria-label="بحث عن سورة" />' +
      '<button type="button" data-act="all">تحديد الكل</button>' +
      '<button type="button" data-act="none">إلغاء الكل</button>' +
      '<button type="button" data-act="play" class="primary">▶ تشغيل المحدد</button>' +
    '</div>' +
    '<div class="surah-picker-grid"></div>' +
    '<label class="radio-repeat-toggle" id="radioRepeatListWrap" title="عند انتهاء آخر سورة محددة يعود للأولى (للحفظ والمراجعة)"><input type="checkbox" id="radioRepeatList" /><span>🔁 تكرار القائمة المحددة</span></label>';
  nav.parentNode.insertBefore(box, nav.nextSibling);
  var rl = box.querySelector("#radioRepeatList"), rlw = box.querySelector("#radioRepeatListWrap");
  rl.checked = _radioRepeatList; rlw.classList.toggle("active", _radioRepeatList);
  rl.addEventListener("change", function() {
    _radioRepeatList = rl.checked; rlw.classList.toggle("active", _radioRepeatList);
    try { localStorage.setItem("sakina_repeat_list", _radioRepeatList ? "1" : "0"); } catch(e) {}
  });
  box.addEventListener("click", function(e) { e.stopPropagation(); });
  box.addEventListener("change", function(e) {
    var cb = e.target.closest(".surah-picker-grid input"); if (!cb) return;
    cb.closest(".surah-picker-item").classList.toggle("checked", cb.checked);
    radioPickerCommit();
  });
  box.querySelector(".surah-picker-search").addEventListener("input", function() {
    var q = this.value.trim();
    box.querySelectorAll(".surah-picker-item").forEach(function(it) {
      it.style.display = (!q || it.textContent.indexOf(q) !== -1) ? "" : "none";
    });
  });
  box.querySelector(".surah-picker-tools").addEventListener("click", function(e) {
    var b = e.target.closest("button"); if (!b) return;
    var act = b.dataset.act;
    if (act === "all" || act === "none") {
      box.querySelectorAll(".surah-picker-item").forEach(function(it) {
        if (it.style.display === "none") return;
        var cb = it.querySelector("input"); cb.checked = (act === "all"); it.classList.toggle("checked", cb.checked);
      });
      radioPickerCommit();
    } else if (act === "play") {
      var st = RADIO_STATIONS[_radioStationIdx], list = getActiveSurahList(st);
      if (list.length) { radioGoToSurah(list[0], true); }
    }
  });
  var btn = document.createElement("button");
  btn.type = "button"; btn.id = "radioSurahPickerBtn"; btn.className = "radio-repeat-toggle";
  btn.title = "اختيار السور التي تريد سماعها (قائمة تشغيل)";
  btn.addEventListener("click", function(e) {
    e.stopPropagation();
    var show = box.style.display === "none";
    if (show) radioBuildSurahPicker();
    box.style.display = show ? "block" : "none";
  });
  nav.insertBefore(btn, nav.querySelector(".radio-surah-label"));
  radioUpdatePickerButton();
}

function radioInitSurahNav(station) {
  var sel = $("#radioSurahSelect");
  if (!sel) return;
  var currentStation = station || RADIO_STATIONS[_radioStationIdx];
  var allowed = getStationSurahList(currentStation);
  sel.innerHTML = "";
  allowed.forEach(function(surahNum) {
    var o = document.createElement("option");
    o.value = surahNum;
    o.textContent = surahNum + ". " + (SURAH_NAMES[surahNum - 1] || ("سورة " + surahNum));
    sel.appendChild(o);
  });
  initSurahPicker();
  radioUpdatePickerButton();
  var pk = $("#radioSurahPicker"); if (pk && pk.style.display !== "none") radioBuildSurahPicker();
}

function radioToggleSurahNav(show) {
  var nav = $("#radioSurahNav");
  if (nav) nav.style.display = show ? "flex" : "none";
}

function radioUpdateSurahLabel() {
  var label = $("#radioSurahLabel");
  if (label && _radioSurahNum >= 1 && _radioSurahNum <= 114) {
    var currentStation = RADIO_STATIONS[_radioStationIdx];
    var allowed = getStationSurahList(currentStation);
    var suffix = hasSurahSelection(currentStation) ? (" (قائمة: " + getActiveSurahList(currentStation).length + " سورة)") : (allowed.length < 114 ? (" (" + allowed.length + " سورة)") : "");
    label.textContent = (SURAH_NAMES[_radioSurahNum - 1] || "") + suffix;
  }
}

function radioGoToSurah(num, forcePlay) {
  var currentStation = RADIO_STATIONS[_radioStationIdx];
  var allowed = getStationSurahList(currentStation);
  if (!allowed.length) allowed = [1];
  if (allowed.indexOf(num) === -1) {
    // اختيار أقرب سورة متاحة لهذا القارئ فقط دون الانتقال لقارئ آخر
    var nextAvail = allowed.find(function(s) { return s >= num; });
    num = nextAvail !== undefined ? nextAvail : allowed[0];
  }
  _radioSurahNum = num;
  var sel = $("#radioSurahSelect");
  if (sel) sel.value = String(num);
  radioUpdateSurahLabel();
  if ((_radioPlaying || forcePlay) && _radioIsDir) {
    radioStop();
    setTimeout(function() { radioPlay(true); }, 80);
  } else if (forcePlay) {
    radioPlay(true);
  }
}

function radioPrevSurah() {
  var st = RADIO_STATIONS[_radioStationIdx];
  var t = stepInList(getActiveSurahList(st), _radioSurahNum, -1, true);
  if (t) radioGoToSurah(t);
}

function radioNextSurah() {
  var st = RADIO_STATIONS[_radioStationIdx];
  var t = stepInList(getActiveSurahList(st), _radioSurahNum, 1, true);
  if (t) radioGoToSurah(t);
}

// خريطة بدائل لإذاعات qurango الحية - عند فشل البث الحي نستخدم المصحف الكامل لنفس القارئ حصراً
var QURANGO_FALLBACK = {
  r_afasy: "https://server8.mp3quran.net/afs/",
  r_sudais: "https://server11.mp3quran.net/sds/",
  r_ajamy: "https://server10.mp3quran.net/ajm/",
  r_shatri: "https://server11.mp3quran.net/shatri/",
  r_ghamdi: null,
  r_hudhaify: "https://server9.mp3quran.net/hthfi/",
  r_abkr: "https://server6.mp3quran.net/abkr/",
  r_johany: null,
  r_sufi: null,
  r_matrod: null,
  r_balilah: "https://server6.mp3quran.net/balilah/",
  r_basit_mjwd: "https://server7.mp3quran.net/basit/",
  r_hussary: "https://server13.mp3quran.net/husr/",
  r_minshawi: "https://server10.mp3quran.net/minsh/",
  r_tablaway: "https://server12.mp3quran.net/tblawi/",
  r_jibreel: "https://server8.mp3quran.net/jbrl/",
  r_yasserdosari: "https://server11.mp3quran.net/yasser/",
  r_maher: "https://server12.mp3quran.net/maher/",
  r_shuraim: "https://server7.mp3quran.net/shur/",
  r_akdr: "https://server6.mp3quran.net/akdr/",
  r_hawashi: "https://server11.mp3quran.net/hawashi/",
  r_tunaiji: "https://server12.mp3quran.net/tnjy/",
  r_abdulazizahmad: "https://server11.mp3quran.net/a_ahmed/",
  r_qatami: "https://server6.mp3quran.net/qtm/",
  r_hani_rifai: "https://server8.mp3quran.net/hani/",
  r_basfer: "https://server6.mp3quran.net/bsfr/",
  r_khayyat: "https://server12.mp3quran.net/kyat/",
  r_qasim: "https://server8.mp3quran.net/qasm/",
  r_obaikan: "https://server12.mp3quran.net/obk/",
  r_ali_jaber: "https://server11.mp3quran.net/a_jbr/",
  r_khalid_qht: "https://server10.mp3quran.net/qht/",
  r_adel_ryan: "https://server8.mp3quran.net/ryan/",
  r_thubti: "https://server6.mp3quran.net/thubti/",
  r_nabil_rifai: "https://server9.mp3quran.net/nabil/",
  r_abdulrahman_majed: "https://server10.mp3quran.net/a_majed/",
  r_abdullah_kandari: "https://server10.mp3quran.net/Abdullahk/",
  r_saleh_habdan: "https://server6.mp3quran.net/habdan/",
  r_abdullah_mousa: "https://server14.mp3quran.net/mousa/Rewayat-Hafs-A-n-Assem/",
  r_abdullah_khalaf: "https://server14.mp3quran.net/khalf/",
  r_mohammad_abdullkarem: "https://server12.mp3quran.net/m_krm/",
  r_mohanna: "https://server11.mp3quran.net/mohna/",
  r_bader_turki: "https://server10.mp3quran.net/bader/Rewayat-Hafs-A-n-Assem/",
  r_nasser_majed: "https://server14.mp3quran.net/nasser_almajed/",
  r_buajan: "https://server8.mp3quran.net/buajan/",
  r_nourin_siddig: null,
  r_mix: null,
};

// ─── مصادر CDN البديلة (alquran.cloud) — مطابقة للقارئ نفسه فقط بدون أي تداخل ───
var CDN_SOURCES = {
  afs: "ar.alafasy", sds: "ar.abdurrahmaansudais", shur: "ar.saudalshuraim",
  basit: "ar.abdulbasitmurattal", husr: "ar.husary",
  minsh: "ar.minshawi", ajm: "ar.ahmadajamy", qtm: "ar.nasserqatami",
  akdr: "ar.ibrahimakhbar",
  maher: "ar.mahermuaiqly", shatri: "ar.abubakrshatri",
  ayyub: "ar.muhammadayyoub", jbrl: "ar.muhammadjibreel",
  bna: "ar.mahmoudalibannah",
  qasm: "ar.abdulmuhsinalqasim",
  bsfr: "ar.abdullahbasfar", hani: "ar.hanirifai",
  thubti: "ar.abdulbariaththubaity",
  frs_a: "ar.faresabbad",
};

function getCdnUrl(reciterPath, surahNum) {
  var id = reciterPath.replace(/^\//, "").replace(/\/$/, "").split("/")[0];
  var edition = CDN_SOURCES[id];
  if (!edition) return null;
  return "https://cdn.islamic.network/quran/audio-surah/128/" + edition + "/" + surahNum + ".mp3";
}

function getCacheFilename(reciterPath, surahNum) {
  // اسم فريد مستقر لكل مصدر. كانت الصيغة السابقة تستخرج "https:" فقط من
  // الروابط الكاملة؛ ولذلك يمكن أن تتصادم ملفات سور قراء مختلفين في الكاش.
  var raw = String(reciterPath || "").trim().toLowerCase();
  var sourceId = raw;
  try {
    var parsed = new URL(raw);
    sourceId = parsed.hostname + parsed.pathname;
  } catch (e) {
    sourceId = raw.replace(/^\//, "");
  }
  sourceId = sourceId.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 110) || "reciter";
  return "quran_" + sourceId + "_" + String(surahNum).padStart(3, "0") + ".mp3";
}

function checkLocalCache(filename) {
  return fetch(SERVER + "/download-status?url=cache&name=" + encodeURIComponent(filename))
    .then(function(r) { return r.json(); })
    .then(function(d) { return d.status === "cached"; })
    .catch(function() { return false; });
}

function cacheAudioInBackground(url, filename) {
  // التخزين يجري داخل الخادم فقط؛ لا نعيد ملف الصوت للمتصفح حتى لا يظهر كتنزيل.
  fetch(SERVER + "/cache-audio?url=" + encodeURIComponent(url) + "&name=" + encodeURIComponent(filename), {
    method: "POST",
    keepalive: true,
  }).catch(function() {});
}

function qurangoFallbackUrl() {
  var st = RADIO_STATIONS[_radioStationIdx];
  if (!st || !st.id || !QURANGO_FALLBACK[st.id]) return null;
  return QURANGO_FALLBACK[st.id];
}

function decodeProxyTargetUrl(url) {
  var s = String(url || "");
  if (s.indexOf(SERVER + "/proxy?url=") === 0) {
    try { return decodeURIComponent(s.slice((SERVER + "/proxy?url=").length)); } catch (e) {}
  }
  return s;
}

function isSameOriginAudioUrl(url) {
  var s = String(url || "");
  return s.indexOf(SERVER) === 0 || (s.startsWith("/") && !s.startsWith("//"));
}

function updateRadioMediaSession(titleText, artistText) {
  try {
    if (!("mediaSession" in navigator)) return;
    var st = RADIO_STATIONS[_radioStationIdx];
    var title = titleText || (st ? stationDisplayName(st) : "سكينة");
    var artist = artistText || (st ? stationDisplayGenre(st) : "سكينة");
    if (typeof MediaMetadata === "function") {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title,
        artist: artist,
        album: localizedText("سكينة", "Sakina"),
        artwork: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      });
    }
    navigator.mediaSession.playbackState = _radioPlaying ? "playing" : "paused";
  } catch (e) {}
}

function initMediaSessionHandlers() {
  try {
    if (!("mediaSession" in navigator) || initMediaSessionHandlers._bound) return;
    initMediaSessionHandlers._bound = true;
    var safeSet = function(act, fn) { try { navigator.mediaSession.setActionHandler(act, fn); } catch (e) {} };
    safeSet("play", function() {
      if (_speechPausedRadio) resumeFromSpeechPause(true);
      else if (!_radioPlaying) radioPlay();
    });
    safeSet("pause", function() { if (_radioPlaying && _radioAudio) _radioAudio.pause(); });
    safeSet("stop", function() { radioStop(); });
    safeSet("nexttrack", function() { if (_radioIsDir) radioNextSurah(); });
    safeSet("previoustrack", function() { if (_radioIsDir) radioPrevSurah(); });
  } catch (e) {}
}

function tryPlayAudio(url, onSuccess, depth) {
  if (!depth) depth = 0;
  var tryQurangoFallback = function() {
    var fbUrl = qurangoFallbackUrl();
    if (fbUrl && url.indexOf(fbUrl) === -1) {
      _radioIsDir = true;
      _radioBaseUrl = fbUrl;
      radioInitSurahNav(RADIO_STATIONS[_radioStationIdx]);
      radioToggleSurahNav(true);
      _radioSurahNum = 1;
      var sel = $("#radioSurahSelect");
      if (sel) sel.value = "1";
      radioUpdateSurahLabel();
      var firstUrl = _radioBaseUrl + "001.mp3";
      tryPlayAudio(SERVER + "/proxy?url=" + encodeURIComponent(firstUrl), onSuccess, 0);
      return true;
    }
    return false;
  };
  if (depth > 2) {
    if (tryQurangoFallback()) return;
    if (_radioIsDir && _radioBaseUrl) {
      radioSkipToNextSurah(1);
      return;
    }
    radioStop();
    $("#radioTrackTitle").textContent = "تعذر التشغيل";
    return;
  }
  // تجنّب كتم Web Audio عبر CORS: إذا كان العنصر مرتبطاً مسبقاً بـ MediaElementSource فلا نُمرّر رابطاً خارجياً غير وكيل
  var targetSrc = url;
  if (_radioAudio._fSrc && !isSameOriginAudioUrl(url) && /^https?:\/\//i.test(url)) {
    targetSrc = SERVER + "/proxy?url=" + encodeURIComponent(url);
  }
  _radioAudio.src = targetSrc;
  _radioAudio.volume = _radioVolume * 0.8;
  _radioAudio.play().then(onSuccess).catch(function() {
    var rawUrl = decodeProxyTargetUrl(url);
    // Fallback 1: try direct if proxy failed (only if uncaptured audio & not cross-reciter redirect on mp3quran)
    if (url.indexOf(SERVER + "/proxy") === 0 && !_radioAudio._fSrc) {
      if (rawUrl && rawUrl !== url && rawUrl.indexOf("mp3quran.net") === -1) {
        tryPlayAudio(rawUrl, onSuccess, depth + 1);
        return;
      }
    }
    // Fallback 2: try verified same-reciter alquran.cloud CDN (decoded target URL, via proxy for Web Audio compatibility)
    var cdnMatch = rawUrl.match(/server\d+\.mp3quran\.net\/([^\/]+)\/0*(\d+)\.mp3/);
    if (cdnMatch && depth < 2) {
      var cdnUrl = getCdnUrl("/" + cdnMatch[1] + "/", parseInt(cdnMatch[2], 10));
      if (cdnUrl) {
        var proxiedCdn = SERVER + "/proxy?url=" + encodeURIComponent(cdnUrl);
        if (proxiedCdn !== url) { tryPlayAudio(proxiedCdn, onSuccess, depth + 1); return; }
      }
    }
    // Fallback 3: live Qurango stream -> full Quran of exact same reciter
    if (!_radioIsDir && tryQurangoFallback()) return;
    // Fallback 4: For directory-based URLs: skip to next available surah in this reciter's surahList (unless offline)
    if (_radioIsDir && _radioBaseUrl) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        radioStop();
        $("#radioTrackTitle").textContent = localizedText("لا يوجد اتصال بالإنترنت", "No internet connection");
        return;
      }
      radioSkipToNextSurah(1);
      return;
    }
    radioStop();
    $("#radioTrackTitle").textContent = (typeof navigator !== "undefined" && navigator.onLine === false)
      ? localizedText("لا يوجد اتصال بالإنترنت", "No internet connection")
      : localizedText("تعذر التشغيل", "Playback failed");
  });
}

var _radioSkipMax = 114;
var _radioSkipCount = 0;

function radioSkipToNextSurah(skipCount) {
  if (!skipCount) skipCount = 0;
  _radioSkipCount = skipCount;
  var station = RADIO_STATIONS[_radioStationIdx];
  var allowed = getActiveSurahList(station);
  var maxSurahs = allowed.length || _radioSkipMax;
  if (_radioSkipCount >= maxSurahs) {
    _radioSurahNum = allowed[0] || 1;
    radioStop();
    $("#radioTrackTitle").textContent = "انتهت السور المتاحة لهذا القارئ";
    return;
  }
  // عند وجود تحديد: لا نلفّ للبداية إلا إذا فُعّل «تكرار القائمة»؛ بدون تحديد يستمر المصحف كاملاً كما كان
  var wrapOk = !hasSurahSelection(station) || _radioRepeatList || skipCount > 0;
  var nextNum = stepInList(allowed, _radioSurahNum, 1, wrapOk);
  if (nextNum === null) {
    radioStop();
    $("#radioTrackTitle").textContent = "✅ انتهت السور المحددة";
    return;
  }
  _radioSurahNum = nextNum;
  var sel = $("#radioSurahSelect");
  if (sel) sel.value = String(_radioSurahNum);
  radioUpdateSurahLabel();
  var st = RADIO_STATIONS[_radioStationIdx];
  var surahFile = (st && st.zeroPad === false) ? _radioSurahNum + ".mp3" : String(_radioSurahNum).padStart(3, "0") + ".mp3";
  var surahUrl = _radioBaseUrl + surahFile;
  var cacheFile = getCacheFilename(_radioBaseUrl, _radioSurahNum);
  var playFromSource = function(src) {
    _radioAudio.src = src;
    _radioAudio.volume = _radioVolume * 0.8;
    _radioAudio.play().then(function() {
      $("#radioTrackTitle").textContent = "سورة " + (SURAH_NAMES[_radioSurahNum - 1] || _radioSurahNum);
      cacheAudioInBackground(surahUrl, cacheFile);
    }).catch(function() {
      radioSkipToNextSurah(_radioSkipCount + 1);
    });
  };
  checkLocalCache(cacheFile).then(function(cached) {
    if (cached) {
      playFromSource(SERVER + "/quran/" + cacheFile);
    } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
      radioStop();
      $("#radioTrackTitle").textContent = localizedText("لا يوجد اتصال بالإنترنت", "No internet connection");
    } else {
      var proxyUrl = SERVER + "/proxy?url=" + encodeURIComponent(surahUrl);
      var tryCdnOrSkip = function() {
        var cdnUrl = getCdnUrl(_radioBaseUrl.replace(/^https?:\/\/[^\/]+/, ""), _radioSurahNum);
        if (cdnUrl) { playFromSource(cdnUrl); } else { radioSkipToNextSurah(_radioSkipCount + 1); }
      };
      fetch(proxyUrl, { method: "HEAD" }).then(function(r) {
        if (r.ok) {
          playFromSource(proxyUrl);
        } else {
          tryCdnOrSkip();
        }
      }).catch(function() {
        tryCdnOrSkip();
      });
    }
  });
}

function radioPlay(navFromSurahChange) {
  var st = RADIO_STATIONS[_radioStationIdx];
  if (!st) return;
  _speechPausedRadio = false;
  updateSpeechPauseBanner(false, "");
  var streamUrl = normalizeRadioUrl(st.url);
  _radioIsDir = streamUrl.endsWith("/");
  if (_radioIsDir) {
    radioInitSurahNav(st);
  }
  radioToggleSurahNav(_radioIsDir);
  if (!_radioAudio) {
    _radioAudio = new Audio();
    _radioAudio.preload = "none";
    _radioAudio.addEventListener("ended", function() {
      if (_radioSurahNum > 0 && _radioBaseUrl) {
        if (_radioRepeatSurah) {
          _radioAudio.currentTime = 0;
          _radioAudio.play().then(function() {
            var sName = SURAH_NAMES[_radioSurahNum - 1] || _radioSurahNum;
            $("#radioTrackTitle").textContent = "🔁 إعادة قراءة سورة " + sName;
          }).catch(function() {
            radioPlay(true);
          });
        } else {
          radioSkipToNextSurah(0);
        }
      } else {
        _radioPlaying = false;
        var btn = $("#radioPlayBtn");
        if (btn) { btn.textContent = "▶"; btn.classList.remove("playing"); }
        $("#radioTrackTitle").textContent = localizedText("انتهى التسجيل", "Finished playing");
      }
    });
    _radioAudio.addEventListener("play", function() {
      _radioPlaying = true;
      var btn = $("#radioPlayBtn");
      if (btn) { btn.textContent = "⏸"; btn.classList.add("playing"); }
      if (isSameOriginAudioUrl(_radioAudio.currentSrc || _radioAudio.src)) _initAnalyser(_radioAudio);
      initMediaSessionHandlers();
      updateRadioMediaSession($("#radioTrackTitle")?.textContent, $("#radioStationName")?.textContent);
      setDesktopPlaybackActive();
    });
    _radioAudio.addEventListener("pause", function() {
      _radioPlaying = false;
      var btn = $("#radioPlayBtn");
      if (btn) { btn.textContent = "▶"; btn.classList.remove("playing"); }
      updateRadioMediaSession($("#radioTrackTitle")?.textContent, $("#radioStationName")?.textContent);
      setDesktopPlaybackActive();
    });
  }
  $("#radioStationName").textContent = stationDisplayName(st);
  var allowed = getStationSurahList(st);
  if (!navFromSurahChange || allowed.indexOf(_radioSurahNum) === -1) {
    var activeList = getActiveSurahList(st);
    _radioSurahNum = activeList[0] || allowed[0] || 1;
  }
  var sel = $("#radioSurahSelect");
  if (sel) sel.value = String(_radioSurahNum);
  radioUpdateSurahLabel();
  if (streamUrl.endsWith("/")) {
    _radioBaseUrl = streamUrl;
    var surahIdx = _radioSurahNum || allowed[0] || 1;
    var surahFile = (st.zeroPad === false) ? surahIdx + ".mp3" : String(surahIdx).padStart(3, "0") + ".mp3";
    var playUrl = _radioBaseUrl + surahFile;
    var cacheFile = getCacheFilename(st.url, surahIdx);
    var onSuccess = function() {
      var titleStr = "سورة " + (SURAH_NAMES[surahIdx - 1] || surahIdx);
      $("#radioTrackTitle").textContent = titleStr;
      updateRadioMediaSession(titleStr, stationDisplayName(st));
      cacheAudioInBackground(playUrl, cacheFile);
    };
    checkLocalCache(cacheFile).then(function(cached) {
      if (cached) {
        tryPlayAudio(SERVER + "/quran/" + cacheFile, onSuccess, 0);
      } else {
        tryPlayAudio(SERVER + "/proxy?url=" + encodeURIComponent(playUrl), onSuccess, 0);
      }
    });
  } else {
    _radioBaseUrl = "";
    var isSingleAudio = /\.mp3(\?|$)/i.test(streamUrl);
    tryPlayAudio(SERVER + "/proxy?url=" + encodeURIComponent(streamUrl), function() {
      if (isSingleAudio) {
        $("#radioTrackTitle").textContent = stationListTitle(st);
      } else {
        $("#radioTrackTitle").textContent = "جاري البث...";
        radioStartMetadata(streamUrl);
      }
    });
  }
}

function radioStop() {
  _speechPausedRadio = false;
  updateSpeechPauseBanner(false, "");
  // إيقاف يدوي: لا تُستأنف الإذاعة بعد انتهاء الأذان.
  _radioPausedForAdhan = false;
  if (_radioMetaInterval) { clearInterval(_radioMetaInterval); _radioMetaInterval = null; }
  if (_radioAudio) { _radioAudio.pause(); _radioAudio.src = ""; }
  _radioPlaying = false;
  var btn = $("#radioPlayBtn");
  if (btn) { btn.textContent = "▶"; btn.classList.remove("playing"); }
  var st = RADIO_STATIONS[_radioStationIdx];
  if (st) $("#radioStationName").textContent = stationDisplayName(st);
  $("#radioTrackTitle").textContent = localizedText("متوقف", "Stopped");
  updateRadioMediaSession(localizedText("متوقف", "Stopped"), st ? stationDisplayName(st) : "");
  setDesktopPlaybackActive();
}

function radioStartMetadata(streamUrl) {
  if (_radioMetaInterval) clearInterval(_radioMetaInterval);
  function fetchMeta() {
    var metaUrl = SERVER + "/icecast-meta?url=" + encodeURIComponent(streamUrl);
    fetch(metaUrl).then(function(r) { return r.json(); }).then(function(meta) {
      if (meta && (meta.title || meta.name)) {
        var title = meta.title || "";
        if (title) $("#radioTrackTitle").textContent = title;
        if (meta.name && !meta.title) $("#radioTrackTitle").textContent = meta.name;
      }
    }).catch(function() {});
  }
  fetchMeta();
  _radioMetaInterval = setInterval(fetchMeta, 15000);
}

function updateRadioDisplay() {
  var st = RADIO_STATIONS[_radioStationIdx] || RADIO_STATIONS[0];
  $("#radioStationName").textContent = stationDisplayName(st);
  if (!_radioPlaying) $("#radioTrackTitle").textContent = "اضغط تشغيل";
}

function saveRadioState() {
  try {
    var st = RADIO_STATIONS[_radioStationIdx];
    localStorage.setItem("radioState", JSON.stringify({ idx: _radioStationIdx, stationId: st ? st.id : "", vol: _radioVolume }));
  } catch(e) {}
}

// واجهة صغيرة لطبقة أندرويد (مكتبة التنزيل): نفس قائمة القراء ونفس أسماء ملفات الحفظ التي يقرؤها المشغل
window.__sakinaRadioApi = {
  stations: function() { return RADIO_STATIONS; },
  isSurahFolder: function(st) { return !!(st && st.url && normalizeRadioUrl(st.url).endsWith("/")); },
  baseUrl: function(st) { return normalizeRadioUrl(st.url); },
  surahUrl: function(st, n) { return normalizeRadioUrl(st.url) + (st.zeroPad === false ? n : String(n).padStart(3, "0")) + ".mp3"; },
  cacheName: function(st, n) { return getCacheFilename(normalizeRadioUrl(st.url), n); },
  cachePrefix: function(st) { return getCacheFilename(normalizeRadioUrl(st.url), 1).replace(/001\.mp3$/, ""); },
  surahList: function(st) { return getStationSurahList(st); },
  title: function(st) { return stationListTitle(st); },
  genre: function(st) { return stationDisplayGenre(st); },
  category: function(st) { return stationCategory(st); },
  surahName: function(n) { return SURAH_NAMES[n - 1] || ("سورة " + n); },
  normalize: normalizeSearchText,
  markPackage: function(st, state) { savePackageState(st, state); renderRadioStations($("#radioStationsList")); },
  play: function(idx, surah) {
    if (!RADIO_STATIONS[idx]) return;
    try { var ac = getAudioCtx(); if (ac && ac.state === "suspended") ac.resume(); } catch (e) {}
    _radioStationIdx = idx; saveRadioState();
    if (surah) _radioSurahNum = surah;
    radioStop();
    radioPlay(!!surah);
    renderRadioStations($("#radioStationsList"));
  },
  refresh: function() { renderRadioStations($("#radioStationsList")); },
};

function init() {
  loadSettings(); loadTrackerData(); applyTheme(); initSettings(); initEvents(); fetchTimes(); restoreRadioCatalog(); initRadioPlayer(); loadOfficialReciters(); loadOfficialRadios();
  window.addEventListener("athany:languagechange", function() {
    updateDisplay();
    buildTimeline();
    renderRadioStations($("#radioStationsList"));
    updateRadioDisplay();
  });
  // طلب إذن الإشعارات عند أول تفاعل (نقرة/لمسة/مفتاح)
  ["pointerdown", "keydown", "touchstart"].forEach(function(evt) {
    window.addEventListener(evt, function handler() {
      requestNotificationPermission();
      window.removeEventListener(evt, handler);
    }, { once: true });
  });
  // اختصارات التثبيت: /?panel=quran أو /?panel=azkar
  try {
    var panelParam = new URLSearchParams(window.location.search).get("panel");
    if (panelParam === "quran") {
      var mushafLink = document.getElementById("mushafReaderToggle");
      if (mushafLink) setTimeout(function() { mushafLink.click(); }, 600);
    } else if (panelParam === "azkar") {
      setTimeout(function() {
        if ($("#azkarToggle")) $("#azkarToggle").click();
      }, 600);
    }
  } catch (e) {}
  // دورة زمنية موحدة - تحديث واحد كل ثانية بدلاً من 3 مؤقتات منفصلة
  var _tickLastSecond = -1;
  setInterval(function() {
    updateDisplay();
    var now = new Date();
    var sec = now.getSeconds();
    // نبض الثواني - يصدر الصوت مرة واحدة فقط عند بداية كل ثانية
    if (sec !== _tickLastSecond) { _tickLastSecond = sec; playTick(); }
    // التحقق من منتصف الليل لتحديث المواقيت (مرة كل دقيقة بدقة)
    if (now.getHours() === 0 && now.getMinutes() === 0 && sec < 3) fetchTimes();
  }, 1000);
  // وعي بالاتصال: تحديث تلقائي عند عودة الإنترنت أو العودة للتبويب
  window.addEventListener("online", () => { if ($("#statusLine")) $("#statusLine").textContent = "↻ عاد الاتصال — جاري التحديث..."; fetchTimes(); });
  window.addEventListener("offline", () => { if ($("#statusLine")) $("#statusLine").textContent = "⚡ وضع دون اتصال — المواعيد من الذاكرة المحلية"; });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (todayKey() !== _lastFetchDay) fetchTimes(); findNext(); updateDisplay(); } });
  if (window.sakinaDesktop && typeof window.sakinaDesktop.onResume === "function") {
    window.sakinaDesktop.onResume(function() {
      if (todayKey() !== _lastFetchDay) fetchTimes();
      findNext();
      updateDisplay();
    });
  }
  // تحديث حالة الفلاتر + تهيئة محلل التردد
  setTimeout(function() {
    _updateFilterStatus();
    var ftog = $("#enableAudioFilters"); if (ftog) ftog.checked = S.filtersEnabled !== false;
    var fpre = $("#audioFilterPreset"); if (fpre) fpre.value = S.filterPreset || "spiritual";
    // تهيئة محلل الترددات وتشغيله مباشرة - يعرض تأثير بصري حتى بدون صوت
    if (window.FreqAnalyzer && !window.FreqAnalyzer.isReady) {
      var ok = window.FreqAnalyzer.init("freqAnalyzerCanvas");
      if (ok) {
        window.FreqAnalyzer.start();
      }
    }
  }, 600);
}


// ═══════════════════════════════════════════════════════════════
//  FREQUENCY ANALYZER - متطور بـ 50+ نمط بصري
//  (محرك مخصص بالكامل + 76 مُصوِّراً مخصصاً — لا يحتاج مكتبات خارجية)
// ═══════════════════════════════════════════════════════════════

function _startFreqAnalyzer(audioEl) {
  if (window.FreqAnalyzer) {
    if (!window.FreqAnalyzer.isReady) {
      window.FreqAnalyzer.init("freqAnalyzerCanvas");
    }
    if (audioEl) {
      try {
        window.FreqAnalyzer.connectAudio(audioEl);
      } catch (e) {}
    } else if (_analyser) {
      try {
        window.FreqAnalyzer.connectAudio(_analyserSource ? _analyserSource.mediaElement : null);
      } catch (e) {}
    }
  }
}

function _stopFreqAnalyzer() {
  if (window.FreqAnalyzer) {
    window.FreqAnalyzer.stop();
    window.FreqAnalyzer.disconnectAudio();
  }
  var canvas = document.getElementById("freqAnalyzerCanvas");
  if (canvas) {
    var ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

  // ═══════════════════════════════════════════════════════════════
  //  EQ CANVAS - shows EQ gain curve + live frequency data
  // ═══════════════════════════════════════════════════════════════
  var _eqCanvasId = null;

  var _eqPresetSliderValues = {
    "flat":       [0,0,0,0,0,0,0,0,0,0],
    "spiritual":  [5,4,2,1,2,3,3,2,-1,-2],
    "bass_boost": [8,7,4,2,1,0,0,0,1,1],
    "vocal":      [-2,-1,0,2,4,4,3,1,0,-1],
    "crystal":    [-3,-1,0,1,2,3,4,4,3,2],
    "warm":       [4,3,2,1,0,-1,-1,-2,-1,0],
    "mosque":     [2,1,0,0,1,3,4,3,2,1],
  };

  function _getCurrentEQCurve() {
    var sliders = document.querySelectorAll("#eqBands .eq-slider");
    if (sliders && sliders.length === 10) {
      return Array.prototype.map.call(sliders, function(sl) { return parseFloat(sl.value) || 0; });
    }
    var activeBtn = document.querySelector(".eq-preset-btn.active");
    var preset = activeBtn ? activeBtn.dataset.preset : "flat";
    return _eqPresetSliderValues[preset] || _eqPresetSliderValues.flat;
  }

  function _setEQSliderValues(preset) {
    var values = _eqPresetSliderValues[preset] || _eqPresetSliderValues.flat;
    var sliders = document.querySelectorAll("#eqBands .eq-slider");
    sliders.forEach(function(slider, i) {
      if (values[i] !== undefined) slider.value = values[i];
    });
  }

  function _startEqCanvas() {
    _stopEqCanvas();
    var canvas = document.getElementById("eqCanvas");
    if (!canvas) return;
    var parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth || 300;
      canvas.height = 100;
    }
    var ctx = canvas.getContext("2d");

    function draw() {
      var w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      var hasAudio = _analyser && _analyserData;
      if (hasAudio) _analyser.getByteFrequencyData(_analyserData);

      var eqCurve = _getCurrentEQCurve();
      var barCount = w < 300 ? 10 : 32;
      var barW = w / barCount;
      var dataLen = hasAudio ? _analyserData.length : 0;

      for (var i = 0; i < barCount; i++) {
        var freqVal = 0;
        if (dataLen > 0) {
          freqVal = _analyserData[Math.floor(i * dataLen / barCount)] / 255;
        }

        // Map bar index to EQ curve (10 bands stretch/compress to barCount)
        var eqIdx = Math.floor(i * 10 / barCount);
        var eqGain = (eqCurve[eqIdx] || 0) / 12;

        // Blend: EQ curve + live audio, biased toward EQ curve when audio is quiet
        var blend = hasAudio ? Math.min(1, freqVal * 2) : 0.3;
        var displayVal = eqGain * (1 - blend) + freqVal * blend;
        var barH = Math.max(2, Math.abs(displayVal) * h * 0.85);
        var x = i * barW + 1;

        // Color: green for boost, red for cut
        var r, g, b;
        if (eqGain >= 0) {
          r = Math.floor(100 + (255 - 100) * eqGain);
          g = Math.floor(200 + (255 - 200) * eqGain);
          b = Math.floor(100 + (200 - 100) * (1 - eqGain));
        } else {
          r = Math.floor(255 + (200 - 255) * Math.abs(eqGain));
          g = Math.floor(80 + (120 - 80) * Math.abs(eqGain));
          b = Math.floor(80 + (120 - 80) * Math.abs(eqGain));
        }

        var grad = ctx.createLinearGradient(0, h - barH, 0, h);
        grad.addColorStop(0, "rgba(" + r + "," + g + "," + b + ",0.9)");
        grad.addColorStop(1, "rgba(" + r + "," + g + "," + b + ",0.2)");
        ctx.fillStyle = grad;
        ctx.fillRect(x, h - barH, barW - 2, barH);

        // Center line
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(0, h / 2, w, 1);
      }

      _eqCanvasId = requestAnimationFrame(draw);
    }
    draw();
  }

  function _stopEqCanvas() {
    if (_eqCanvasId) { cancelAnimationFrame(_eqCanvasId); _eqCanvasId = null; }
  }

  // ═══════════════════════════════════════════════════════════════
  //  AUDIO PROCESSOR PANEL - works with existing filter system
  // ═══════════════════════════════════════════════════════════════
  function initAudioProcessorPanel() {
    var toggle = document.getElementById("audioProcessorToggle");
    var overlay = document.getElementById("audioProcessorOverlay");
    var close = document.getElementById("closeAudioProcessor");

    if (toggle && overlay) {
      toggle.addEventListener("click", function() {
        var willOpen = overlay.classList.contains("hidden");
        overlay.classList.toggle("hidden");
        overlay.setAttribute("aria-hidden", willOpen ? "false" : "true");
        if (willOpen) {
          _buildEQSliders();
          _startEqCanvas();
          _startEnhancedVisualizer(document.querySelector(".visualizer-mode-btn.active")?.dataset?.mode || "frequency");
        } else {
          _stopEqCanvas();
          _stopEnhancedVisualizer();
        }
      });
    }

    if (close && overlay) {
      close.addEventListener("click", function() {
        overlay.classList.add("hidden");
        overlay.setAttribute("aria-hidden", "true");
        _stopEqCanvas();
        _stopEnhancedVisualizer();
      });
    }

    // EQ preset buttons - sync _fNodes, Equalizer, ReverbEngine, and Settings controls
    document.querySelectorAll(".eq-preset-btn").forEach(function(btn) {
      btn.addEventListener("click", function() {
        document.querySelectorAll(".eq-preset-btn").forEach(function(b) { b.classList.remove("active"); });
        btn.classList.add("active");
        var preset = btn.dataset.preset;
        var presetMap = {
          "flat": "none", "spiritual": "spiritual", "bass_boost": "bassboost",
          "vocal": "vocal", "crystal": "crystal", "warm": "bass_warm", "mosque": "spiritual"
        };
        S.filterPreset = presetMap[preset] || "spiritual";
        S.filtersEnabled = preset !== "flat";
        if (_fReady) _applyPreset(S.filterPreset, S.filtersEnabled);
        var ftog = $("#enableAudioFilters");
        var fpre = $("#audioFilterPreset");
        if (ftog) ftog.checked = S.filtersEnabled;
        if (fpre) fpre.value = S.filterPreset;
        if (window.AdhanEnhancements && window.AdhanEnhancements.Equalizer) {
          var eq = window.AdhanEnhancements.Equalizer;
          var ctx = getAudioCtx();
          if (ctx && !eq.ready) eq.init(ctx);
          if (eq.ready) eq.applyPreset(preset);
        }
        if (window.AdhanEnhancements && window.AdhanEnhancements.ReverbEngine) {
          var rv = window.AdhanEnhancements.ReverbEngine;
          var mixSlider = document.getElementById("reverbMix");
          if (preset === "mosque") {
            if (mixSlider) mixSlider.value = "35";
            if (rv.ready) rv.setMix(0.35);
          } else if (preset === "flat") {
            if (mixSlider) mixSlider.value = "0";
            if (rv.ready) rv.setMix(0);
          }
        }
        _updateFilterStatus();
        _setEQSliderValues(preset);
        saveSettings();
      });
    });

    // Visualizer mode buttons with actual rendering
    var _enhancedVizId = null;
    var enhancedCanvas = document.getElementById("enhancedVisualizerCanvas");
    var enhancedCtx = enhancedCanvas ? enhancedCanvas.getContext("2d") : null;

    function _resizeEnhancedCanvas() {
      if (!enhancedCanvas || !enhancedCtx) return;
      var parent = enhancedCanvas.parentElement;
      if (parent) {
        enhancedCanvas.width = parent.clientWidth || 400;
        enhancedCanvas.height = parent.clientHeight || 200;
      }
    }

    function _startEnhancedVisualizer(mode) {
      _stopEnhancedVisualizer();
      if (!enhancedCtx || !enhancedCanvas) return;
      _resizeEnhancedCanvas();

      var spectroData = [];
      var spectroW = 256;

      function draw() {
        var w = enhancedCanvas.width, h = enhancedCanvas.height;
        enhancedCtx.clearRect(0, 0, w, h);

        var hasAudio = _analyser && _analyserData;
        if (hasAudio) _analyser.getByteFrequencyData(_analyserData);

        if (mode === "frequency") {
          // Frequency bar graph
          var barCount = Math.min(64, Math.floor(w / 6));
          var barW = w / barCount;
          var dataLen = hasAudio ? _analyserData.length : 0;
          for (var i = 0; i < barCount; i++) {
            var val = 0;
            if (dataLen > 0) val = _analyserData[Math.floor(i * dataLen / barCount)] / 255;
            else val = Math.sin(Date.now() * 0.002 + i * 0.15) * 0.3 + 0.3;
            var barH = Math.max(1, val * h * 0.9);
            var x = i * barW;
            var hue = 38 + i * 2;
            enhancedCtx.fillStyle = "hsla(" + hue + ", 85%, 55%, 0.85)";
            enhancedCtx.fillRect(x, h - barH, barW - 1, barH);
          }
        } else if (mode === "waveform") {
          // Waveform from frequency data
          var len = hasAudio ? _analyserData.length : 128;
          var step = Math.max(1, Math.floor(len / w));
          enhancedCtx.beginPath();
          enhancedCtx.strokeStyle = "rgba(212, 175, 55, 0.8)";
          enhancedCtx.lineWidth = 2;
          for (var xi = 0; xi < w; xi++) {
            var idx = Math.floor(xi * step / 1);
            if (idx >= len) idx = len - 1;
            var sample = 0;
            if (hasAudio) sample = _analyserData[idx] / 255;
            else sample = Math.sin(Date.now() * 0.003 + xi * 0.05) * 0.4 + 0.5;
            var yPos = h - sample * h;
            if (xi === 0) enhancedCtx.moveTo(xi, yPos);
            else enhancedCtx.lineTo(xi, yPos);
          }
          enhancedCtx.stroke();
          // Mirror
          enhancedCtx.beginPath();
          enhancedCtx.strokeStyle = "rgba(212, 175, 55, 0.3)";
          for (var xj = 0; xj < w; xj++) {
            var idxj = Math.floor(xj * step / 1);
            if (idxj >= len) idxj = len - 1;
            var samplej = 0;
            if (hasAudio) samplej = _analyserData[idxj] / 255;
            else samplej = Math.sin(Date.now() * 0.003 + xj * 0.05) * 0.4 + 0.5;
            var yj = samplej * h;
            if (xj === 0) enhancedCtx.moveTo(xj, yj);
            else enhancedCtx.lineTo(xj, yj);
          }
          enhancedCtx.stroke();
        } else if (mode === "spectrogram") {
          // Simple spectrogram (scrolling heat map)
          var specLen = hasAudio ? _analyserData.length : 0;
          var col = new Uint8Array(specLen || 128);
          if (hasAudio) {
            for (var si = 0; si < specLen; si++) col[si] = _analyserData[si];
          } else {
            for (var si = 0; si < 128; si++) col[si] = Math.floor(Math.sin(Date.now() * 0.001 + si * 0.3) * 100 + 120);
          }
          spectroData.push(col);
          if (spectroData.length > h) spectroData.shift();

          var specH = enhancedCanvas.height;
          for (var row = 0; row < spectroData.length; row++) {
            var rowData = spectroData[row];
            for (var sc = 0; sc < (rowData.length > 0 ? Math.min(rowData.length, w) : 0); sc++) {
              var sv = rowData[sc] / 255;
              var sr = Math.floor(sv * 255);
              var sg = Math.floor(sv * 200);
              var sb = Math.floor(sv * 100);
              enhancedCtx.fillStyle = "rgb(" + sr + "," + sg + "," + sb + ")";
              enhancedCtx.fillRect(sc, specH - spectroData.length + row, 1, 1);
            }
          }
        }

        _enhancedVizId = requestAnimationFrame(draw);
      }
      draw();
    }

    function _stopEnhancedVisualizer() {
      if (_enhancedVizId) { cancelAnimationFrame(_enhancedVizId); _enhancedVizId = null; }
    }

    document.querySelectorAll(".visualizer-mode-btn").forEach(function(btn) {
      btn.addEventListener("click", function() {
        document.querySelectorAll(".visualizer-mode-btn").forEach(function(b) { b.classList.remove("active"); });
        btn.classList.add("active");
        _startEnhancedVisualizer(btn.dataset.mode);
      });
    });

    // Reverb controls
    var reverbMix = document.getElementById("reverbMix");
    var reverbDecay = document.getElementById("reverbDecay");
    if (reverbMix) {
      reverbMix.addEventListener("input", async function(e) {
        if (window.AdhanEnhancements && window.AdhanEnhancements.ReverbEngine) {
          var rv = window.AdhanEnhancements.ReverbEngine;
          var ctx = getAudioCtx();
          if (ctx && !rv.ready) await rv.init(ctx);
          rv.setMix(e.target.value / 100);
        }
      });
    }
    if (reverbDecay) {
      reverbDecay.addEventListener("input", async function(e) {
        if (window.AdhanEnhancements && window.AdhanEnhancements.ReverbEngine) {
          var ctx = getAudioCtx();
          if (ctx) await window.AdhanEnhancements.ReverbEngine.setDecayTime(ctx, (e.target.value / 100) * 4.5);
        }
      });
    }
  }

  function _buildEQSliders() {
    var container = document.getElementById("eqBands");
    if (!container || container.children.length > 0) return;
    var freqs = ["32", "64", "125", "250", "500", "1K", "2K", "4K", "8K", "16K"];
    var initVals = _eqPresetSliderValues.spiritual || [0,0,0,0,0,0,0,0,0,0];
    freqs.forEach(function(freq, i) {
      var band = document.createElement("div");
      band.className = "eq-band";
      var slider = document.createElement("input");
      slider.type = "range"; slider.className = "eq-slider";
      slider.min = "-12"; slider.max = "12"; slider.value = String(initVals[i] || 0);
      slider.setAttribute("orient", "vertical");
      slider.setAttribute("aria-label", freq + " Hz");
      var label = document.createElement("span");
      label.className = "eq-label"; label.textContent = freq;
      band.appendChild(slider); band.appendChild(label);
      container.appendChild(band);
      slider.addEventListener("input", function(e) {
        var val = parseFloat(e.target.value) || 0;
        var eq = window.AdhanEnhancements && window.AdhanEnhancements.Equalizer;
        if (eq && eq.ready) {
          eq.setBand(i, val);
          return;
        }
        if (_fReady && _fNodes.bassWarm) {
          var ctx = getAudioCtx();
          if (!ctx) return;
          var t = 0.15;
          if (i < 2) _fNodes.bassWarm.gain.setTargetAtTime(val * 0.5, ctx.currentTime, t);
          else if (i < 5) _fNodes.midClear.gain.setTargetAtTime(val * 0.5, ctx.currentTime, t);
          else if (i < 8) _fNodes.presence.gain.setTargetAtTime(val * 0.5, ctx.currentTime, t);
          else _fNodes.highCut.gain.setTargetAtTime(val * 0.5, ctx.currentTime, t);
        }
      });
    });
  }

  // Prayer celebration triggers
  function triggerPrayerCelebration() { if (window.VisualEffects) window.VisualEffects.celebrate("prayer"); }
  function triggerFireworks() { if (window.VisualEffects) window.VisualEffects.celebrate("fireworks"); }
  function triggerStarsCelebration() { if (window.VisualEffects) window.VisualEffects.celebrate("stars"); }
  function triggerSnowEffect() { if (window.VisualEffects) window.VisualEffects.celebrate("snow"); }
  function triggerIslamicCelebration() { if (window.VisualEffects) window.VisualEffects.celebrate("islamic"); }

  // Init audio processor panel
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAudioProcessorPanel);
  } else {
    initAudioProcessorPanel();
  }


  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();



