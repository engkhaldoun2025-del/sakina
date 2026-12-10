// يجهّز مجلد www لنسخة أندرويد من ملفات الويب نفسها في المجلد الأب:
// ينسخ الملفات اللازمة فقط، ويحقن طبقة التوافق android-shim.js أولاً في كل صفحة،
// ويُعطّل تشغيل الأذان داخل الصفحة حين يتولاه إشعار النظام (حتى لا يتكرر الصوت).
const fs = require("fs");
const path = require("path");

const APP = path.resolve(__dirname, "..");
const SRC = path.resolve(APP, "..");
const WWW = path.join(APP, "www");

const FILES = [
  "index.html", "app.js", "styles.css", "glass3d.css", "enhancements.js", "visual-effects.js",
  "custom-visualizers.js", "luxury-background.js", "localization.js", "frequency-analyzer.js",
  "manifest.json", "dua.html", "mushaf.html", "mushaf-viewer.js", "mushaf.css",
];
const DIRS = ["lib", "icons", "audio", "quran-mushaf"];
const SKIP_DIRS = new Set(["thumbs"]);

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(SRC, f), path.join(WWW, f));
for (const d of DIRS) copyDir(path.join(SRC, d), path.join(WWW, d));
fs.copyFileSync(path.join(APP, "shim", "android-shim.js"), path.join(WWW, "android-shim.js"));
fs.copyFileSync(path.join(APP, "shim", "android-library.js"), path.join(WWW, "android-library.js"));

const SHIM_TAG = '<script src="android-shim.js"></script>';
const LIB_TAG = '<script src="android-library.js"></script>';
let injected = 0;
for (const f of FILES.filter((f) => f.endsWith(".html"))) {
  const file = path.join(WWW, f);
  let html = fs.readFileSync(file, "utf8");
  // أول عنصر في <head> حتى يسبق أي سكربت آخر
  html = html.replace(/<head([^>]*)>/i, (m) => { injected += 1; return m + "\n    " + SHIM_TAG; });
  // مكتبة التلاوات (تنزيل القرّاء) في الصفحة الرئيسية فقط، بعد كل السكربتات
  if (f === "index.html") {
    if (!/<\/body>/i.test(html)) throw new Error("</body> not found in index.html");
    // رقم إصدار أندرويد في نافذة «حول» (قد يختلف عن إصدار ويندوز)
    const androidVersion = require(path.join(APP, "package.json")).version;
    html = html.replace(/(<p class="about-version">[\s\S]*?<\/span>\s*)[\d.]+/, "$1" + androidVersion);
    html = html.replace(/<\/body>/i, "  " + LIB_TAG + "\n</body>");
  }
  fs.writeFileSync(file, html);
}

// الشفرة الأصلية (Java) والموارد تُحفظ في android-app/native بمسار قصير وتُنسخ لمشروع أندرويد عند كل بناء
const ANDROID_MAIN = path.join(APP, "android", "app", "src", "main");
const NATIVE = path.join(APP, "native");
if (fs.existsSync(ANDROID_MAIN) && fs.existsSync(NATIVE)) {
  const JAVA_DIR = path.join(ANDROID_MAIN, "java", "com", "sakina", "app");
  for (const f of fs.readdirSync(path.join(NATIVE, "java"))) {
    if (f.endsWith(".java")) fs.copyFileSync(path.join(NATIVE, "java", f), path.join(JAVA_DIR, f));
  }
  copyDir(path.join(NATIVE, "res"), path.join(ANDROID_MAIN, "res"));
  // إعداد أمان الشبكة (جذر شهادات Let's Encrypt للهواتف القديمة)
  const manifestPath = path.join(ANDROID_MAIN, "AndroidManifest.xml");
  let manifest = fs.readFileSync(manifestPath, "utf8");
  let manifestChanged = false;
  if (!manifest.includes("android:networkSecurityConfig")) {
    manifest = manifest.replace(/<application\b/, '<application\n        android:networkSecurityConfig="@xml/network_security_config"');
    manifestChanged = true;
  }
  if (manifest.includes('android:usesCleartextTraffic="true"')) {
    manifest = manifest.replace(/\s*android:usesCleartextTraffic="true"/g, "");
    manifestChanged = true;
  }
  if (manifestChanged) fs.writeFileSync(manifestPath, manifest);
}

// الأذان داخل الصفحة يتوقف عندما يتولاه إشعار النظام (وإلا سُمع مرتين)
const appJs = path.join(WWW, "app.js");
let js = fs.readFileSync(appJs, "utf8");
// يقبل أي صيغة داخل playAdhan() ولا ينكسر إذا تغيّر جسم الدالة في app.js
const marker = /function playAdhan\s*\([^)]*\)\s*\{(?:\r?\n\s*if \(S\.adhanSound === "none"\) return;)?/;
if (!marker.test(js)) throw new Error("playAdhan() marker not found in app.js — update prepare-www.cjs");
js = js.replace(marker, (m) => m + "\n  if (window.__sakinaNativeAdhan) return; // أندرويد: الأذان عبر إشعار النظام");
fs.writeFileSync(appJs, js);

// أصوات الأذان كموارد أصلية لقنوات الإشعارات (res/raw)
const RAW = path.join(APP, "android", "app", "src", "main", "res", "raw");
if (fs.existsSync(path.join(APP, "android"))) {
  fs.mkdirSync(RAW, { recursive: true });
  for (const v of ["makkah", "alafasy", "refaat", "qatami"]) {
    fs.copyFileSync(path.join(SRC, "audio", "adhan", v + ".mp3"), path.join(RAW, "adhan_" + v + ".mp3"));
  }
}

console.log(`www ready: ${FILES.length} files, ${DIRS.length} folders, shim injected in ${injected} pages`);
