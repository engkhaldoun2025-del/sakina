/**
 * Sakina Local Server — v2.0
 * ---------------------------------------------------
 * - حماية من Path Traversal عند تقديم الملفات المحلية
 * - دعم Range Requests (تقديم/تأخير الصوت يعمل بسلاسة)
 * - ضغط gzip للملفات النصية (أسرع تحميل)
 * - ETag + Cache-Control ذكية
 * - مهلات زمنية (timeouts) لكل طلبات الـ proxy
 * - إيقاف آمن (graceful shutdown) ورسالة واضحة عند انشغال المنفذ
 */
"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const net = require("net");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const { spawn } = require("child_process");
const os = require("os");

function readInstanceToken() {
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg.startsWith("--health-token=")) return arg.slice("--health-token=".length);
    if (arg === "--health-token" && process.argv[i + 1]) return process.argv[i + 1];
  }
  return process.env.SAKINA_INSTANCE_TOKEN || "";
}

const INSTANCE_TOKEN = readInstanceToken();
const PORT_CONFLICT_EXIT_CODE = 42;
const CACHE_JOB_ERROR_TTL_MS = 5 * 60 * 1000;

const BASE = __dirname;
// عند تشغيل نسخة سطح المكتب تُحفظ السور والتنزيلات في بيانات المستخدم،
// بدلاً من مجلد التثبيت المحمي. يظل التشغيل عبر المتصفح متوافقاً مع البنية السابقة.
const DATA_ROOT = process.env.ATHANY_DATA_DIR ? path.resolve(process.env.ATHANY_DATA_DIR) : BASE;
const DIR = path.join(DATA_ROOT, "downloads");
const QURAN_DIR = path.join(DATA_ROOT, "quran");
const PORT = parseInt(process.env.ATHANY_PORT, 10) || 8766;
const ALLOWED_ORIGINS = new Set([
  `http://127.0.0.1:${PORT}`,
  `http://localhost:${PORT}`,
  `http://[::1]:${PORT}`,
]);
const PROXY_TIMEOUT_MS = 15000;
const CATALOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let recitersCache = { ar: { expiresAt: 0, data: null }, en: { expiresAt: 0, data: null } };
let radiosCache = { ar: { expiresAt: 0, data: null }, en: { expiresAt: 0, data: null } };
const ayatTimingCache = new Map();
// مهام التخزين الخلفي الحالية، لمنع تنزيل الملف نفسه أكثر من مرة بالتوازي.
const audioCacheJobs = new Map();

if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
if (!fs.existsSync(QURAN_DIR)) fs.mkdirSync(QURAN_DIR, { recursive: true });
// تنظيف ملفات الكاش القديمة المتصادمة (https__*.mp3 أو ملفات القراء غير المكتملة قبل الإصدار 3.8)
[QURAN_DIR, DIR].forEach((folder) => {
  try {
    fs.readdirSync(folder).forEach((file) => {
      if (/^(https__|quran_server13_mp3quran_net_braak_|braak_|quran_server11_mp3quran_net_hazza_|quran_server8_mp3quran_net_fahad_otibi_)/i.test(file)) {
        try { fs.unlinkSync(path.join(folder, file)); } catch (_) {}
      }
    });
  } catch (_) {}
});

// ---------------------------------------------------------------------
// MIME types
// ---------------------------------------------------------------------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".opus": "audio/opus",
  ".wasm": "application/wasm",
  ".avif": "image/avif",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".webmanifest", ".txt", ".map"]);
// ملفات ومجلدات لا يجب تقديمها أبداً عبر HTTP
const BLOCKED_FILES = new Set([
  "server.js",
  "desktop-main.cjs",
  "preload.cjs",
  "start.bat",
  "launch.vbs",
  "package.json",
  "package-lock.json",
  "sakina_cert.pfx",
  "sakina_public.cer",
  "license",
]);
const BLOCKED_DIRS = new Set([
  "backups",
  "build",
  "release",
  "node_modules",
  "android-app",
  "downloads",
  "docs",
  "sakina-tafaseer",
  "نسخة_ويندوز",
  "نسخة_اندرويد",
  "ملفات_تطوير_مؤجلة",
  "دليل_واجهة_سكينة",
]);
const BLOCKED_EXTS = new Set([".bat", ".vbs", ".pfx", ".cer", ".md", ".bak", ".log", ".cjs", ".yml", ".yaml"]);

function isBlockedRelativePath(relPath) {
  const clean = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean) return false;
  const parts = clean.split("/").filter(Boolean);
  if (!parts.length) return false;
  for (const part of parts) {
    if (part.startsWith(".")) return true;
  }
  if (BLOCKED_DIRS.has(parts[0].toLowerCase())) return true;
  const base = parts[parts.length - 1].toLowerCase();
  if (BLOCKED_FILES.has(base)) return true;
  if (BLOCKED_EXTS.has(path.extname(base))) return true;
  if (/^تقرير_.*\.html$/i.test(base)) return true;
  return false;
}

// ---------------------------------------------------------------------
// URL safety helper – prevent SSRF into private or localhost addresses
// ---------------------------------------------------------------------
function isPrivateIPv4Octets(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(rawHost) {
  const host = rawHost.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!host || host === "::" || host === "::1") return true;
  if (/^(0+:){7}0*[01]$/.test(host)) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^f[cd][0-9a-f]{2}$/.test(host)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true;
  const dottedMapped = /^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (dottedMapped) {
    return isPrivateIPv4Octets(
      Number(dottedMapped[1]), Number(dottedMapped[2]),
      Number(dottedMapped[3]), Number(dottedMapped[4])
    );
  }
  const hexMapped = /^(?:::ffff:|(?:0+:){5}ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return isPrivateIPv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
  }
  if (host.startsWith("::ffff:")) return true;
  return false;
}

function isSafeUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const rawHost = parsed.hostname.toLowerCase();
    if (!rawHost) return false;
    if (
      rawHost === "localhost" ||
      rawHost.endsWith(".localhost") ||
      rawHost.endsWith(".local") ||
      rawHost.endsWith(".internal")
    ) return false;
    const unbracketed = rawHost.replace(/^\[|\]$/g, "");
    const ipVer = net.isIP(unbracketed);
    if (ipVer === 4) {
      const octets = unbracketed.split(".").map(Number);
      return !isPrivateIPv4Octets(octets[0], octets[1], octets[2], octets[3]);
    }
    if (ipVer === 6) {
      return !isPrivateIPv6(unbracketed);
    }
    if (/^(0x[0-9a-f]+|\d+|0[0-7]+)$/i.test(unbracketed)) return false;
    return true;
  } catch (_) {
    return false;
  }
}

// منع Path Traversal: المسار الناتج يجب أن يبقى داخل المجلد الأساسي
function safeJoin(base, target) {
  const resolved = path.resolve(base, "." + path.sep + target.replace(/^[/\\]+/, ""));
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

// فك تشفير URI بشكل تكراري لمنع الهجمات ذات التشفير المزدوج (%252e -> %2e -> .)
function safeDecode(str) {
  let prev;
  let decoded = str;
  do {
    prev = decoded;
    decoded = decodeURIComponent(decoded);
  } while (decoded !== prev);
  return decoded;
}

function sendJson(res, code, obj) {
  if (res.headersSent) return;
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function fetchJson(target, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5 || !isSafeUrl(target)) return reject(new Error("Unsafe URL"));
    let parsed;
    try { parsed = new URL(target); } catch (_) { return reject(new Error("Invalid URL")); }
    const mod = parsed.protocol === "https:" ? https : http;
    const request = mod.get(target, {
      headers: {
        "Accept": "application/json",
        "User-Agent": "Sakina/3.3 (+local Quran player)",
      },
    }, (upstream) => {
      if (upstream.statusCode >= 300 && upstream.statusCode < 400 && upstream.headers.location) {
        let location = upstream.headers.location;
        if (location.startsWith("/")) location = new URL(target).origin + location;
        upstream.resume();
        return fetchJson(location, depth + 1).then(resolve, reject);
      }
      if (upstream.statusCode !== 200) {
        upstream.resume();
        return reject(new Error("Remote HTTP " + upstream.statusCode));
      }
      const chunks = [];
      let size = 0;
      upstream.on("data", (chunk) => {
        size += chunk.length;
        if (size <= 8 * 1024 * 1024) chunks.push(chunk);
      });
      upstream.on("end", () => {
        if (size > 8 * 1024 * 1024) return reject(new Error("Remote response too large"));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch (_) { reject(new Error("Invalid JSON response")); }
      });
      upstream.on("error", reject);
    });
    request.setTimeout(PROXY_TIMEOUT_MS, () => request.destroy(new Error("Remote timeout")));
    request.on("error", reject);
  });
}

// تجربة أكثر من مصدر رسمي بالتتابع، مع الاحتفاظ بآخر خطأ للتشخيص.
async function fetchJsonAny(targets) {
  let lastError = null;
  for (const target of targets) {
    try {
      return await fetchJson(target);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("No JSON source available");
}

// ---------------------------------------------------------------------
// التفاسير عند الطلب (منذ 3.9.2)
// الصغيرة مضمّنة في التطبيق، والكبيرة تُنزَّل سورةً سورة وتُحفظ في بيانات المستخدم
// لتعمل بعدها دون إنترنت. يمكن أيضاً وضع مجلد "tafaseer" كامل بجوار Sakina.exe.
// ---------------------------------------------------------------------
const TAFSEER_BOOKS = new Set([
  "muyassar", "maany", "nozool-wahidy", "saady", "earab", "baghawy",
  "katheer", "waseet", "qortoby", "tanweer", "tabary",
]);
const TAFSEER_BUNDLED_DIR = path.join(BASE, "quran-mushaf", "tafaseer");
const TAFSEER_CACHE_DIR = path.join(DATA_ROOT, "tafaseer");
const TAFSEER_SIDELOAD_DIR = path.join(path.dirname(process.execPath), "tafaseer");
const TAFSEER_REMOTE_BASES = (process.env.SAKINA_TAFSEER_URL
  ? [process.env.SAKINA_TAFSEER_URL]
  : [
      "https://cdn.jsdelivr.net/gh/engkhaldoun2025-del/sakina-tafaseer@main",
      "https://raw.githubusercontent.com/engkhaldoun2025-del/sakina-tafaseer/main",
    ]).map((u) => u.replace(/\/+$/, ""));
const tafseerJobs = new Map();      // تنزيل سورة واحدة جارٍ: book/sura -> Promise
const tafseerBulk = new Map();      // تنزيل تفسير كامل: book -> { running, failed }

function tafseerLocalFile(book, sura) {
  for (const dir of [TAFSEER_BUNDLED_DIR, TAFSEER_CACHE_DIR, TAFSEER_SIDELOAD_DIR]) {
    const file = path.join(dir, book, sura + ".json");
    if (fs.existsSync(file)) return file;
  }
  return null;
}

function isTafseerBundled(book) {
  return fs.existsSync(path.join(TAFSEER_BUNDLED_DIR, book));
}

function notFoundError() {
  const e = new Error("Not found");
  e.code = "NOT_FOUND";
  return e;
}

function getTafseerSura(book, sura) {
  const local = tafseerLocalFile(book, sura);
  if (local) return fs.promises.readFile(local, "utf8");
  // التفسير المضمّن لا يغطي كل السور (مثل أسباب النزول): لا داعي للإنترنت
  if (isTafseerBundled(book)) return Promise.reject(notFoundError());
  const key = book + "/" + sura;
  if (tafseerJobs.has(key)) return tafseerJobs.get(key);
  const job = (async () => {
    let lastError = null;
    for (const base of TAFSEER_REMOTE_BASES) {
      try {
        const data = await fetchJson(`${base}/${book}/${sura}.json`);
        if (!Array.isArray(data)) throw new Error("Unexpected tafseer format");
        const body = JSON.stringify(data);
        const dir = path.join(TAFSEER_CACHE_DIR, book);
        await fs.promises.mkdir(dir, { recursive: true });
        const tmp = path.join(dir, sura + ".json.part");
        await fs.promises.writeFile(tmp, body);
        await fs.promises.rename(tmp, path.join(dir, sura + ".json"));
        return body;
      } catch (error) {
        // التفاسير المنزَّلة تغطي السور الـ114 كلها، فـ404 هنا يعني أن المصدر غير متاح لا أن السورة بلا تفسير
        lastError = error;
      }
    }
    throw lastError || new Error("No tafseer source");
  })();
  tafseerJobs.set(key, job);
  job.finally(() => tafseerJobs.delete(key)).catch(() => {});
  return job;
}

function tafseerStatus(book) {
  const found = new Set();
  for (const dir of [TAFSEER_BUNDLED_DIR, TAFSEER_CACHE_DIR, TAFSEER_SIDELOAD_DIR]) {
    try {
      const entries = fs.readdirSync(path.join(dir, book));
      for (const entry of entries) {
        const m = /^(\d{1,3})\.json$/.exec(entry);
        if (!m) continue;
        const s = parseInt(m[1], 10);
        if (s >= 1 && s <= 114) found.add(s);
      }
    } catch (_) {}
  }
  const bulk = tafseerBulk.get(book) || { running: false, failed: 0 };
  return { book, bundled: isTafseerBundled(book), saved: found.size, total: 114, running: bulk.running, failed: bulk.failed };
}

function downloadWholeTafseer(book) {
  const current = tafseerBulk.get(book);
  if ((current && current.running) || isTafseerBundled(book)) return;
  const state = { running: true, failed: 0 };
  tafseerBulk.set(book, state);
  const queue = [];
  for (let s = 1; s <= 114; s += 1) if (!tafseerLocalFile(book, s)) queue.push(s);
  const worker = async () => {
    while (queue.length) {
      const sura = queue.shift();
      try { await getTafseerSura(book, sura); }
      catch (error) { if (error.code !== "NOT_FOUND") state.failed += 1; }
    }
  };
  Promise.all([worker(), worker(), worker(), worker()]).finally(() => { state.running = false; });
}

// منع إعادة التوجيه الخاطئة في mp3quran عندما تكون السورة غير متوفرة للقارئ فيوجّه الخادم لقارئ آخر (مثل المنشاوي)
function getMp3QuranSlug(u) {
  try {
    const parsed = new URL(u);
    if (!parsed.hostname.endsWith("mp3quran.net")) return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parsed.hostname === "cdn.mp3quran.net" && parts[0] === "audio" && parts[1]) {
      return { type: "cdn", slug: parts[1].toLowerCase() };
    }
    if (/^server\d+\.mp3quran\.net$/i.test(parsed.hostname) && parts[0]) {
      return { type: "server", slug: parts[0].toLowerCase() };
    }
  } catch (_) {}
  return null;
}

function isCrossReciterRedirect(fromUrl, toUrl) {
  const a = getMp3QuranSlug(fromUrl);
  const b = getMp3QuranSlug(toUrl);
  if (!a || !b) return false;
  return a.slug !== b.slug;
}

// تخزين صوت من مصدر موثوق داخل الخادم فقط؛ لا يُرسل محتوى الملف إلى المتصفح.
function cacheRemoteAudio(target, outputPath, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error("Too many redirects"));
    let parsed;
    try { parsed = new URL(target); } catch (_) { return reject(new Error("Invalid URL")); }
    const mod = parsed.protocol === "https:" ? https : http;
    const tempPath = outputPath + ".part";
    fs.unlink(tempPath, () => {});
    const request = mod.get(target, {
      headers: { "User-Agent": "Sakina/3.9.7 (+local Quran cache)" },
    }, (upstream) => {
      if (upstream.statusCode >= 300 && upstream.statusCode < 400 && upstream.headers.location) {
        let location = upstream.headers.location;
        if (location.startsWith("/")) location = new URL(target).origin + location;
        upstream.resume();
        if (!isSafeUrl(location)) return reject(new Error("Unsafe redirect"));
        if (isCrossReciterRedirect(target, location)) return reject(new Error("Cross-reciter redirect blocked"));
        return cacheRemoteAudio(location, outputPath, depth + 1).then(resolve, reject);
      }
      if (upstream.statusCode !== 200) {
        upstream.resume();
        return reject(new Error("Remote HTTP " + upstream.statusCode));
      }
      const fileStream = fs.createWriteStream(tempPath);
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        fileStream.destroy();
        fs.unlink(tempPath, () => {});
        reject(error);
      };
      upstream.on("error", fail);
      fileStream.on("error", fail);
      fileStream.on("finish", () => {
        fileStream.close((closeError) => {
          if (closeError) return fail(closeError);
          fs.rename(tempPath, outputPath, (renameError) => {
            if (renameError && renameError.code !== "EEXIST") return fail(renameError);
            if (renameError && renameError.code === "EEXIST") fs.unlink(tempPath, () => {});
            if (settled) return;
            settled = true;
            resolve();
          });
        });
      });
      upstream.pipe(fileStream);
    });
    request.setTimeout(60000, () => request.destroy(new Error("Remote timeout")));
    request.on("error", reject);
  });
}

// توحيد اختلاف أسماء الحقول بين API v3 وملف radio_ar.json الاحتياطي.
function normalizeRadiosPayload(data) {
  const source = Array.isArray(data?.radios) ? data.radios : (Array.isArray(data?.Radios) ? data.Radios : []);
  const radios = source.map((radio) => ({
    id: radio.id ?? radio.Id ?? "",
    name: String(radio.name ?? radio.Name ?? "إذاعة قرآن").trim(),
    url: String(radio.url ?? radio.URL ?? "").trim(),
    recent_date: radio.recent_date ?? radio.RecentDate ?? null,
  })).filter((radio) => radio.url && /^https?:\/\//i.test(radio.url));
  return { radios };
}

// ---------------------------------------------------------------------
// Proxy with redirects + timeout
// ---------------------------------------------------------------------
function proxyUrl(target, res, followRedirects, depth = 0, rangeHeader = "") {
  if (depth > 5) { if (!res.headersSent) res.writeHead(508); res.end("Too many redirects"); return; }
  let parsedTarget;
  try { parsedTarget = new URL(target); } catch (_) { if (!res.headersSent) res.writeHead(400); res.end("Invalid URL"); return; }
  const mod = parsedTarget.protocol === "https:" ? https : http;
  let referer = "";
  if (parsedTarget.hostname.endsWith("mp3quran.net")) {
    referer = "https://www.mp3quran.net/";
  } else if (parsedTarget.hostname.endsWith("archive.org")) {
    referer = "https://archive.org/";
  }
  const reqHeaders = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "audio/mpeg, audio/ogg, audio/*, */*",
    "Accept-Language": "ar,en;q=0.9",
  };
  if (referer) reqHeaders["Referer"] = referer;
  if (rangeHeader) reqHeaders["Range"] = rangeHeader;
  const opts = { headers: reqHeaders };
  let redirected = false;
  const upstream = mod.get(target, opts, (proxyRes) => {
    if (followRedirects && proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
      let loc = proxyRes.headers.location;
      if (loc.startsWith("/")) loc = parsedTarget.origin + loc;
      proxyRes.resume();
      if (!isSafeUrl(loc)) { if (!res.headersSent) res.writeHead(400); res.end("Unsafe redirect"); return; }
      if (isCrossReciterRedirect(target, loc)) {
        if (!res.headersSent) res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Surah not available for this reciter");
        return;
      }
      redirected = true;
      proxyUrl(loc, res, true, depth + 1, rangeHeader);
      return;
    }
    const headers = {
      "Content-Type": proxyRes.headers["content-type"] || "audio/mpeg",
    };
    if (proxyRes.headers["content-length"]) headers["Content-Length"] = proxyRes.headers["content-length"];
    if (proxyRes.headers["content-range"]) headers["Content-Range"] = proxyRes.headers["content-range"];
    if (proxyRes.headers["content-disposition"]) headers["Content-Disposition"] = proxyRes.headers["content-disposition"];
    if (proxyRes.headers["accept-ranges"]) headers["Accept-Ranges"] = proxyRes.headers["accept-ranges"];
    if (!res.headersSent) res.writeHead(proxyRes.statusCode, headers);
    proxyRes.on("error", () => {
      if (!res.headersSent) { res.writeHead(502); res.end("Proxy stream error"); }
      else if (!res.destroyed) { res.destroy(); }
    });
    proxyRes.pipe(res);
  });
  upstream.setTimeout(PROXY_TIMEOUT_MS, () => {
    upstream.destroy();
    if (!res.headersSent) { res.writeHead(504); res.end("Upstream timeout"); }
  });
  upstream.on("error", () => {
    if (!res.headersSent) { res.writeHead(502); res.end("Proxy error"); }
  });
  const onClientClose = () => { if (!redirected) upstream.destroy(); };
  res.once("close", onClientClose);
  upstream.on("close", () => res.removeListener("close", onClientClose));
}

// ---------------------------------------------------------------------
// Icecast stream metadata (StreamTitle)
// ---------------------------------------------------------------------
function fetchIcecastMetadata(target, res, depth = 0) {
  if (depth > 5) { sendJson(res, 508, { error: "Too many redirects" }); return; }
  let parsedTarget;
  try { parsedTarget = new URL(target); } catch (_) { sendJson(res, 400, { error: "Invalid URL" }); return; }
  const mod = parsedTarget.protocol === "https:" ? https : http;
  let redirected = false;
  const req = mod.get(target, { headers: {
    "Icy-MetaData": "1",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120",
    "Referer": "https://backup.qurango.net/",
    "Accept": "*/*",
  }}, (proxyRes) => {
    if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
      let loc = proxyRes.headers.location;
      if (loc.startsWith("/")) loc = parsedTarget.origin + loc;
      proxyRes.resume();
      if (!isSafeUrl(loc)) { sendJson(res, 400, { error: "Unsafe redirect" }); return; }
      redirected = true;
      fetchIcecastMetadata(loc, res, depth + 1);
      return;
    }

    const metadata = {
      name: proxyRes.headers["icy-name"] || "",
      genre: proxyRes.headers["icy-genre"] || "",
      title: "",
      url: proxyRes.headers["icy-url"] || "",
      bitrate: proxyRes.headers["icy-br"] || "",
    };

    const icyMetaInt = parseInt(proxyRes.headers["icy-metaint"], 10);
    if (!icyMetaInt || icyMetaInt <= 0) {
      sendJson(res, 200, metadata);
      proxyRes.destroy();
      return;
    }

    let bytesUntilMeta = icyMetaInt;
    let metaLength = 0;
    let metaBuffer = Buffer.alloc(0);
    let readingMeta = false;
    let metaDataParsed = false;
    const finish = () => {
      if (metaDataParsed) return;
      metaDataParsed = true;
      extractTitle(metadata, metaBuffer.slice(0, metaLength));
      if (!res.headersSent) sendJson(res, 200, metadata);
      proxyRes.destroy();
    };

    proxyRes.on("data", (chunk) => {
      if (metaDataParsed) return;
      bytesUntilMeta -= chunk.length;
      if (bytesUntilMeta <= 0 && !readingMeta) {
        const offset = chunk.length + bytesUntilMeta; // موضع بايت طول الميتاداتا
        const metaByte = chunk[offset] || 0;
        metaLength = metaByte * 16;
        if (metaLength > 0) {
          readingMeta = true;
          metaBuffer = chunk.slice(offset + 1);
          if (metaBuffer.length >= metaLength) finish();
        } else {
          finish();
        }
      } else if (readingMeta) {
        metaBuffer = Buffer.concat([metaBuffer, chunk]);
        if (metaBuffer.length >= metaLength) finish();
      }
    });
    proxyRes.on("end", finish);
    proxyRes.on("error", finish);
  });

  req.on("error", () => {
    if (!res.headersSent) sendJson(res, 502, { error: "Failed to connect" });
  });
  req.setTimeout(5000, () => {
    req.destroy();
    if (!res.headersSent) sendJson(res, 504, { error: "Timeout" });
  });
  const onClientClose = () => { if (!redirected) req.destroy(); };
  res.once("close", onClientClose);
  req.on("close", () => res.removeListener("close", onClientClose));
}

function extractTitle(metadata, metaBuffer) {
  try {
    const str = metaBuffer.toString("utf8");
    const match = str.match(/StreamTitle='([^']*)'/);
    if (match && match[1]) metadata.title = match[1].trim();
  } catch (e) {}
}

// ---------------------------------------------------------------------
// Static file serving: streams + Range + gzip + ETag
// ---------------------------------------------------------------------
function serveFile(req, res, fullPath, cacheControl) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end("Method not allowed");
    return;
  }
  const isHead = req.method === "HEAD";
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); res.end("Not found"); return; }
    const ext = path.extname(fullPath).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";
    const etag = '"' + crypto.createHash("md5").update(stat.mtimeMs + "-" + stat.size).digest("hex") + '"';

    const baseHeaders = {
      "Content-Type": type,
      "Cache-Control": cacheControl || "no-cache",
      "ETag": etag,
      "Last-Modified": stat.mtime.toUTCString(),
      "X-Content-Type-Options": "nosniff",
      "Vary": "Accept-Encoding",
    };

    // 304 Not Modified
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, baseHeaders);
      res.end();
      return;
    }

    const isAudio = type.startsWith("audio/");
    const range = req.headers.range;

    // Range requests (ضروري للتنقل داخل ملفات الصوت)
    if (range && isAudio) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== "" || m[2] !== "")) {
        let start = m[1] === "" ? undefined : parseInt(m[1], 10);
        let end = m[2] === "" ? undefined : parseInt(m[2], 10);
        if (start === undefined) {
          if (!end || end <= 0 || stat.size === 0) {
            res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
            res.end();
            return;
          }
          start = stat.size - end;
          end = stat.size - 1;
        } else if (end === undefined || end >= stat.size) {
          end = stat.size - 1;
        }
        if (isNaN(start) || isNaN(end) || start < 0 || start >= stat.size || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
          res.end();
          return;
        }
        res.writeHead(206, Object.assign({}, baseHeaders, {
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
        }));
        if (isHead) { res.end(); return; }
        const rs = fs.createReadStream(fullPath, { start, end });
        const onStreamErr = () => {
          rs.destroy();
          if (!res.headersSent) { res.writeHead(500); res.end("Read error"); }
          else if (!res.destroyed) { res.destroy(); }
        };
        rs.on("error", onStreamErr);
        res.once("close", () => rs.destroy());
        rs.pipe(res);
        return;
      }
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return;
    }

    if (isAudio) baseHeaders["Accept-Ranges"] = "bytes";

    // ضغط gzip للملفات النصية
    const acceptsGzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    if (acceptsGzip && COMPRESSIBLE.has(ext) && stat.size > 1024) {
      res.writeHead(200, Object.assign({}, baseHeaders, { "Content-Encoding": "gzip" }));
      if (isHead) { res.end(); return; }
      const rs = fs.createReadStream(fullPath);
      const gz = zlib.createGzip({ level: 6 });
      const onStreamErr = () => {
        rs.destroy();
        gz.destroy();
        if (!res.headersSent) { res.writeHead(500); res.end("Read error"); }
        else if (!res.destroyed) { res.destroy(); }
      };
      rs.on("error", onStreamErr);
      gz.on("error", onStreamErr);
      res.once("close", () => { rs.destroy(); gz.destroy(); });
      rs.pipe(gz).pipe(res);
      return;
    }

    res.writeHead(200, Object.assign({}, baseHeaders, { "Content-Length": stat.size }));
    if (isHead) { res.end(); return; }
    const rs = fs.createReadStream(fullPath);
    rs.on("error", () => {
      rs.destroy();
      if (!res.headersSent) { res.writeHead(500); res.end("Read error"); }
      else if (!res.destroyed) { res.destroy(); }
    });
    res.once("close", () => rs.destroy());
    rs.pipe(res);
  });
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Range, X-Sakina-Token");
    return true;
  }
  return !origin;
}

function isCrossSiteRequest(req) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return true;
  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") return true;
  return false;
}

function findAyatExecutable() {
  const candidates = [
    path.join(BASE, "..", "Ayat-v1.4_standard", "Ayat-v1.4.exe"),
    path.join(path.dirname(process.execPath), "Ayat-v1.4_standard", "Ayat-v1.4.exe"),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs", "Ayat-v1.4_standard", "Ayat-v1.4.exe") : "",
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Ayat-v1.4_standard", "Ayat-v1.4.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Ayat-v1.4_standard", "Ayat-v1.4.exe"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch (_) {}
  }
  return null;
}

function pruneOldCacheJobErrors() {
  const now = Date.now();
  for (const [k, v] of audioCacheJobs.entries()) {
    if (v && v.status === "error" && now - v.updatedAt > CACHE_JOB_ERROR_TTL_MS) {
      audioCacheJobs.delete(k);
    }
  }
}

// ---------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------
const server = http.createServer((req, res) => {
  const originAllowed = applyCorsHeaders(req, res);
  // ترويسات الأمان الحديثة (الإصدار 3.8)
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Permissions-Policy", "geolocation=(self), notifications=(self), microphone=(self), fullscreen=(self), camera=()");
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' data: https://fonts.gstatic.com; " +
    "img-src 'self' data: blob:; " +
    "media-src 'self' blob: http: https:; " +
    "connect-src 'self' http: https:; " +
    "worker-src 'self'; " +
    "manifest-src 'self'");
  if (req.method === "OPTIONS") {
    if (!originAllowed) { res.writeHead(403); res.end("Forbidden"); return; }
    res.writeHead(204); res.end(); return;
  }

  let urlPath;
  try { urlPath = safeDecode(req.url.split("?")[0]); }
  catch (_) { res.writeHead(400); res.end("Bad request"); return; }
  const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?") + 1) : "";

  if (urlPath === "/api/health") {
    if (req.method !== "GET" && req.method !== "HEAD") { sendJson(res, 405, { error: "Method not allowed" }); return; }
    const params = new URLSearchParams(query);
    const provided = params.get("token") || "";
    const payload = { ok: true, app: "sakina", port: PORT };
    if (INSTANCE_TOKEN && provided === INSTANCE_TOKEN) payload.tokenMatch = true;
    if (req.method === "HEAD") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end();
      return;
    }
    sendJson(res, 200, payload);
    return;
  }

  if (urlPath === "/api/shutdown") {
    if (req.method !== "POST") { sendJson(res, 405, { error: "POST required" }); return; }
    const remote = req.socket && req.socket.remoteAddress;
    const isLoopback = remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
    const tokenHeader = req.headers["x-sakina-token"] || "";
    if (!isLoopback || !INSTANCE_TOKEN || tokenHeader !== INSTANCE_TOKEN) {
      sendJson(res, 403, { error: "Forbidden" });
      return;
    }
    sendJson(res, 200, { ok: true });
    shutdown();
    return;
  }

  if (
    isCrossSiteRequest(req) &&
    (req.method === "POST" ||
      urlPath === "/open-ayat" ||
      urlPath === "/proxy" ||
      urlPath === "/icecast-meta" ||
      urlPath === "/cache-audio" ||
      urlPath === "/download" ||
      urlPath.startsWith("/api/"))
  ) {
    sendJson(res, 403, { error: "Cross-origin access denied" });
    return;
  }

  // التفاسير: ملف لكل سورة، من النسخة المضمّنة أو المحفوظة أو تُنزَّل عند الطلب
  const tafseerMatch = /^\/api\/tafseer\/([a-z-]+)\/(\d{1,3}|status|download)$/.exec(urlPath);
  if (tafseerMatch && TAFSEER_BOOKS.has(tafseerMatch[1])) {
    const book = tafseerMatch[1];
    const action = tafseerMatch[2];
    if (action === "status") {
      sendJson(res, 200, tafseerStatus(book));
      return;
    }
    if (action === "download") {
      if (req.method !== "POST") { sendJson(res, 405, { error: "POST required" }); return; }
      downloadWholeTafseer(book);
      sendJson(res, 202, tafseerStatus(book));
      return;
    }
    const sura = parseInt(action, 10);
    if (!(sura >= 1 && sura <= 114)) { sendJson(res, 400, { error: "Invalid sura" }); return; }
    getTafseerSura(book, sura)
      .then((body) => {
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=604800",
        });
        res.end(body);
      })
      .catch((err) => {
        const missing = err && err.code === "NOT_FOUND";
        sendJson(res, missing ? 404 : 502, { error: missing ? "No tafseer for this sura" : "offline", detail: err && err.message });
      });
    return;
  }

  // فتح تطبيق آيات
  if (urlPath === "/open-ayat") {
    const ayatPath = findAyatExecutable();
    if (ayatPath) {
      try {
        const child = spawn(ayatPath, [], { detached: true, stdio: "ignore", windowsHide: false });
        child.on("error", (err) => console.error("Ayat launch error:", err.message));
        child.unref();
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("جاري فتح تطبيق آيات...");
      } catch (err) {
        console.error("Ayat launch error:", err.message);
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("تعذر فتح تطبيق آيات.");
      }
    } else {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("تطبيق آيات غير موجود. يرجى تثبيته أولاً.");
    }
    return;
  }

  // توقيتات الآيات الدقيقة (بالملي ثانية) لمزامنة الكتابة مع القراءة في المصحف الشريف
  if (urlPath === "/api/ayat-timing") {
    const params = new URLSearchParams(query);
    const surah = parseInt(params.get("surah"), 10);
    const readId = parseInt(params.get("read"), 10) || 123;
    if (!surah || surah < 1 || surah > 114) {
      sendJson(res, 400, { error: "Invalid surah number" });
      return;
    }
    const cacheKey = `${readId}:${surah}`;
    const cached = ayatTimingCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader("Cache-Control", "public, max-age=86400");
      sendJson(res, 200, cached.data);
      return;
    }
    const timingUrl = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${surah}&read=${readId}`;
    fetchJsonAny([timingUrl])
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("Unexpected timing format");
        ayatTimingCache.set(cacheKey, { data, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
        res.setHeader("Cache-Control", "public, max-age=86400");
        sendJson(res, 200, data);
      })
      .catch((err) => {
        sendJson(res, 502, { error: err.message || "Unable to fetch ayat timing" });
      });
    return;
  }

  // قائمة القراء والمصاحف من واجهة MP3Quran الرسمية، مع كاش محلي لتقليل الاعتماد على الشبكة.
  if (urlPath === "/api/reciters") {
    const language = new URLSearchParams(query).get("lang") === "en" ? "en" : "ar";
    const cache = recitersCache[language];
    if (cache.data && cache.expiresAt > Date.now()) {
      res.setHeader("Cache-Control", "public, max-age=21600");
      sendJson(res, 200, cache.data);
      return;
    }
    const sources = language === "en"
      ? ["https://www.mp3quran.net/api/v3/reciters?language=eng", "https://www.mp3quran.net/api/v3/reciters?language=en"]
      : ["https://www.mp3quran.net/api/v3/reciters?language=ara", "https://www.mp3quran.net/api/v3/reciters?language=ar"];
    fetchJsonAny(sources)
      .then((data) => {
        if (!data || !Array.isArray(data.reciters)) throw new Error("Unexpected reciters response");
        recitersCache[language] = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
        res.setHeader("Cache-Control", "public, max-age=21600");
        sendJson(res, 200, data);
      })
      .catch((error) => {
        console.error("Reciters API error:", error.message);
        if (cache.data) {
          res.setHeader("X-Data-Stale", "1");
          sendJson(res, 200, cache.data);
        } else {
          sendJson(res, 502, { error: language === "en" ? "Unable to load reciters" : "تعذر تحميل قائمة القراء" });
        }
      });
    return;
  }

  // قائمة الإذاعات الحية من واجهة MP3Quran الرسمية.
  if (urlPath === "/api/radios") {
    const language = new URLSearchParams(query).get("lang") === "en" ? "en" : "ar";
    const cache = radiosCache[language];
    if (cache.data && cache.expiresAt > Date.now()) {
      res.setHeader("Cache-Control", "public, max-age=21600");
      sendJson(res, 200, cache.data);
      return;
    }
    const sources = language === "en"
      ? ["https://www.mp3quran.net/api/v3/radios?language=eng", "https://www.mp3quran.net/api/v3/radios?language=en"]
      : ["https://www.mp3quran.net/api/v3/radios?language=ar", "https://www.mp3quran.net/api/radio/radio_ar.json"];
    fetchJsonAny(sources)
      .then((data) => {
        const normalized = normalizeRadiosPayload(data);
        if (!normalized.radios.length) throw new Error("Unexpected radios response");
        radiosCache[language] = { data: normalized, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
        res.setHeader("Cache-Control", "public, max-age=21600");
        sendJson(res, 200, normalized);
      })
      .catch((error) => {
        console.error("Radios API error:", error.message);
        if (cache.data) {
          res.setHeader("X-Data-Stale", "1");
          sendJson(res, 200, cache.data);
        } else {
          sendJson(res, 502, { error: language === "en" ? "Unable to load radio stations" : "تعذر تحميل قائمة الإذاعات" });
        }
      });
    return;
  }

  // Proxy: /proxy?url=ENCODED_URL
  if (urlPath === "/proxy") {
    const u = new URLSearchParams(query).get("url");
    if (!u) { res.writeHead(400); res.end("Missing url"); return; }
    if (!isSafeUrl(u)) { res.writeHead(400); res.end("Unsafe URL"); return; }
    proxyUrl(u, res, true, 0, req.headers["range"] || "");
    return;
  }

  // Icecast metadata: /icecast-meta?url=ENCODED_URL
  if (urlPath === "/icecast-meta") {
    const u = new URLSearchParams(query).get("url");
    if (!u) { res.writeHead(400); res.end("Missing url"); return; }
    if (!isSafeUrl(u)) { res.writeHead(400); res.end("Unsafe URL"); return; }
    fetchIcecastMetadata(u, res);
    return;
  }

  // ملفات القرآن المحلية: /quran/FILE
  if (urlPath.startsWith("/quran/")) {
    const fileName = path.basename(urlPath);
    const filePath = safeJoin(QURAN_DIR, fileName);
    if (!filePath) { res.writeHead(403); res.end("Forbidden"); return; }
    serveFile(req, res, filePath, "public, max-age=31536000, immutable");
    return;
  }

  // الملفات الصوتية المحلية: /audio/adhan/FILE
  if (urlPath.startsWith("/audio/")) {
    const relativePath = urlPath.slice("/audio/".length);
    const filePath = safeJoin(path.join(BASE, "audio"), relativePath);
    if (!filePath) { res.writeHead(403); res.end("Forbidden"); return; }
    serveFile(req, res, filePath, "public, max-age=31536000, immutable");
    return;
  }

  // تخزين صوت في الخلفية: لا يعيد الملف للمتصفح ولا يفتح مربع تنزيل.
  if (urlPath === "/cache-audio") {
    if (req.method !== "POST") { sendJson(res, 405, { error: "Method not allowed" }); return; }
    const params = new URLSearchParams(query);
    const u = params.get("url");
    const name = params.get("name") || "surah.mp3";
    if (!u || !isSafeUrl(u)) { sendJson(res, 400, { error: "Unsafe or missing URL" }); return; }
    const safeName = path.basename(name).replace(/[^a-zA-Z0-9_\-\. \u0600-\u06FF]/g, "_");
    const quranPath = path.join(QURAN_DIR, safeName);
    if (fs.existsSync(quranPath) || fs.existsSync(path.join(DIR, safeName))) {
      sendJson(res, 200, { status: "cached" });
      return;
    }
    pruneOldCacheJobErrors();
    const existingJob = audioCacheJobs.get(quranPath);
    if (existingJob && existingJob.status === "caching") {
      sendJson(res, 202, { status: "caching" });
      return;
    }
    audioCacheJobs.set(quranPath, { status: "caching", updatedAt: Date.now() });
    cacheRemoteAudio(u, quranPath)
      .then(() => {
        audioCacheJobs.delete(quranPath);
      })
      .catch((error) => {
        const message = (error && error.message) || "Download failed";
        console.error("Background audio cache error:", message);
        audioCacheJobs.set(quranPath, { status: "error", error: message, updatedAt: Date.now() });
      });
    sendJson(res, 202, { status: "caching" });
    return;
  }

  // التنزيل والحفظ: /download?url=ENCODED_URL&name=FILE_NAME
  if (urlPath === "/download") {
    const params = new URLSearchParams(query);
    const u = params.get("url");
    const name = params.get("name") || "surah.mp3";
    if (!u) { res.writeHead(400); res.end("Missing url"); return; }
    if (!isSafeUrl(u)) { res.writeHead(400); res.end("Unsafe URL"); return; }
    const safeName = path.basename(name).replace(/[^a-zA-Z0-9_\-\. \u0600-\u06FF]/g, "_");
    const quranPath = path.join(QURAN_DIR, safeName);
    const dlPath = path.join(DIR, safeName);
    const existing = fs.existsSync(quranPath) ? quranPath : (fs.existsSync(dlPath) ? dlPath : null);
    if (existing) {
      // مخزّن مسبقاً → قدّمه مع دعم Range
      serveFile(req, res, existing, "public, max-age=31536000, immutable");
      return;
    }
    const tmpPath = `${quranPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.part`;
    let activeUpstream = null;
    let activeFileStream = null;
    let finished = false;
    const cleanupTmp = () => {
      if (activeFileStream) { try { activeFileStream.destroy(); } catch (_) {} activeFileStream = null; }
      fs.unlink(tmpPath, () => {});
    };
    const onClientClose = () => {
      if (activeUpstream) { try { activeUpstream.destroy(); } catch (_) {} }
      if (!finished) cleanupTmp();
    };
    res.once("close", onClientClose);

    const doRequest = (url, depth = 0) => {
      if (depth > 5) { res.removeListener("close", onClientClose); if (!res.headersSent) res.writeHead(508); res.end("Too many redirects"); return; }
      let mod;
      try { mod = new URL(url).protocol === "https:" ? https : http; }
      catch (_) { res.removeListener("close", onClientClose); if (!res.headersSent) res.writeHead(400); res.end("Invalid URL"); return; }
      const upstream = mod.get(url, (proxyRes) => {
        if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
          let loc = proxyRes.headers.location;
          if (loc.startsWith("/")) loc = new URL(url).origin + loc;
          proxyRes.resume();
          if (!isSafeUrl(loc)) {
            res.removeListener("close", onClientClose);
            if (!res.headersSent) res.writeHead(400);
            res.end("Unsafe redirect");
            return;
          }
          if (isCrossReciterRedirect(url, loc)) {
            res.removeListener("close", onClientClose);
            if (!res.headersSent) res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Surah not available for this reciter");
            return;
          }
          doRequest(loc, depth + 1);
          return;
        }
        if (proxyRes.statusCode !== 200) {
          res.removeListener("close", onClientClose);
          if (!res.headersSent) {
            res.writeHead(proxyRes.statusCode, {
              "Content-Type": proxyRes.headers["content-type"] || "text/plain; charset=utf-8",
            });
          }
          proxyRes.on("error", () => { if (!res.destroyed) res.destroy(); });
          proxyRes.pipe(res);
          return;
        }
        const headers = {
          "Content-Type": proxyRes.headers["content-type"] || "audio/mpeg",
          "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(safeName),
        };
        if (proxyRes.headers["content-length"]) headers["Content-Length"] = proxyRes.headers["content-length"];
        if (!res.headersSent) res.writeHead(200, headers);
        // الحفظ في ملف مؤقت معزول ثم إعادة التسمية عند الاكتمال (لا ملفات ناقصة)
        const fileStream = fs.createWriteStream(tmpPath);
        activeFileStream = fileStream;
        proxyRes.pipe(fileStream);
        proxyRes.pipe(res);
        fileStream.on("finish", () => {
          fileStream.close(() => {
            finished = true;
            res.removeListener("close", onClientClose);
            fs.rename(tmpPath, quranPath, (renameErr) => {
              if (renameErr) fs.unlink(tmpPath, () => {});
            });
          });
        });
        fileStream.on("error", cleanupTmp);
        proxyRes.on("error", () => {
          cleanupTmp();
          if (!res.destroyed) res.destroy();
        });
      });
      activeUpstream = upstream;
      upstream.setTimeout(60000, () => {
        upstream.destroy();
        cleanupTmp();
        res.removeListener("close", onClientClose);
        if (!res.headersSent) { res.writeHead(504); res.end("Download timeout"); }
      });
      upstream.on("error", () => {
        cleanupTmp();
        res.removeListener("close", onClientClose);
        if (!res.headersSent) { res.writeHead(502); res.end("Download error"); }
      });
    };
    doRequest(u);
    return;
  }

  // حالة التنزيل
  if (urlPath === "/download-status") {
    const params = new URLSearchParams(query);
    const u = params.get("url");
    const name = params.get("name") || "surah.mp3";
    if (!u) { sendJson(res, 400, { status: "error", error: "Missing url" }); return; }
    const safeName = path.basename(name).replace(/[^a-zA-Z0-9_\-\. \u0600-\u06FF]/g, "_");
    const quranPath = path.join(QURAN_DIR, safeName);
    const cached = fs.existsSync(quranPath) || fs.existsSync(path.join(DIR, safeName));
    if (cached) {
      sendJson(res, 200, { status: "cached" });
      return;
    }
    pruneOldCacheJobErrors();
    const job = audioCacheJobs.get(quranPath);
    if (job && job.status === "caching") {
      sendJson(res, 200, { status: "caching" });
      return;
    }
    if (job && job.status === "error") {
      sendJson(res, 200, { status: "error", error: job.error || "Download failed" });
      return;
    }
    sendJson(res, 200, { status: "new" });
    return;
  }

  // وكيل قديم: /mp3/HOST/PATH
  if (urlPath.startsWith("/mp3/")) {
    const target = "https://" + urlPath.substring(5);
    if (!isSafeUrl(target)) { res.writeHead(400); res.end("Unsafe URL"); return; }
    proxyUrl(target, res, true);
    return;
  }

  // ملفات المصحف (Mushaf images) - كاش طويل الأمد
  if (urlPath.startsWith("/quran-mushaf/")) {
    const fullPath = safeJoin(BASE, urlPath);
    if (!fullPath) { res.writeHead(403); res.end("Forbidden"); return; }
    serveFile(req, res, fullPath, "public, max-age=31536000, immutable");
    return;
  }

  // الملفات المحلية (مع حماية من Path Traversal)
  const rel = urlPath === "/" ? "index.html" : urlPath;
  if (isBlockedRelativePath(rel)) { res.writeHead(403); res.end("Forbidden"); return; }
  const fullPath = safeJoin(BASE, rel);
  if (!fullPath) { res.writeHead(403); res.end("Forbidden"); return; }
  serveFile(req, res, fullPath, "no-cache");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`✓ Sakina server running → http://127.0.0.1:${PORT}`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`✗ المنفذ ${PORT} مشغول بالفعل. أغلق النسخة السابقة أو غيّر المنفذ عبر ATHANY_PORT.`);
    process.exit(PORT_CONFLICT_EXIT_CODE);
  }
  console.error("Server error:", err);
});

// إيقاف آمن
function shutdown() {
  console.log("\n⏻ إيقاف الخادم...");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
