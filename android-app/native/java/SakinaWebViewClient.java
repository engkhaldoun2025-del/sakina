package com.sakina.app;

import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * وكيل الصوت الأصلي لنسخة أندرويد — المقابل لمسارَي /proxy و/icecast-meta في server.js.
 *
 *   /__media?u=<url>   يمرّر الصوت (السور والإذاعات) من عنوان التطبيق نفسه:
 *                      فيعمل محلل الترددات والمعادل، ويُمنع تحويل السورة إلى قارئ آخر، مع دعم Range.
 *   /__probe?u=<url>   فحص تشخيصي: هل يصل الوكيل الأصلي إلى الملف؟ ولماذا لا؟ (JSON)
 *   /__icy?u=<url>     عنوان المقطع الحالي في بث الإذاعة.
 *   /__cache, /__cachestatus, /__cachelist, /__cachedelete, /quran/<name>
 *                      حفظ السور للاستماع دون إنترنت وإدارتها.
 *
 * 3.9.6: كل الأخطاء تُلتقط (لا استثناءات صامتة)، وتُعاد برسالة سبب واضحة في ترويسة X-Sakina-Error،
 * وطلبات HEAD تُنفَّذ كـ GET لبايت واحد (بعض شبكات CDN ترفض HEAD)، ومحاولة ثانية بهوية مختلفة
 * عند الرفض 403/429/503، وتسجيل في logcat بالوسم "Sakina".
 */
public class SakinaWebViewClient extends BridgeWebViewClient {

    private static final String TAG = "Sakina";
    private static final int CONNECT_TIMEOUT_MS = 12000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final int MAX_REDIRECTS = 6;
    private static final String UA_APP = "Sakina/3.9.6 (Android; Quran player)";

    private final Bridge bridge;
    private final String uaWebView;

    public SakinaWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
        String ua;
        try {
            ua = WebSettings.getDefaultUserAgent(bridge.getContext());
        } catch (Exception e) {
            ua = "Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
        }
        this.uaWebView = ua;
        CACHE_POOL.execute(this::cleanStalePartFiles);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        try {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (path != null && path.startsWith("/__") || (path != null && path.startsWith("/quran/"))) {
                if (isAppOrigin(uri) && !request.isForMainFrame()) {
                    switch (path) {
                        case "/__media": return handleMedia(request, uri.getQueryParameter("u"));
                        case "/__probe": return handleProbe(uri.getQueryParameter("u"));
                        case "/__icy": return handleIcy(uri.getQueryParameter("u"));
                        case "/__cache": return startCache(uri.getQueryParameter("u"), uri.getQueryParameter("name"));
                        case "/__cachestatus": return cacheStatus(uri.getQueryParameter("name"));
                        case "/__cachelist": return cacheList(uri.getQueryParameter("prefix"));
                        case "/__cachedelete": return cacheDelete(uri.getQueryParameter("name"), uri.getQueryParameter("prefix"));
                        default:
                            if (path.startsWith("/quran/")) return serveCached(request, uri.getLastPathSegment());
                    }
                }
            }
        } catch (Throwable t) {
            // لا نترك أي خطأ يُسقط الطلب بصمت أو يُغلق التطبيق
            Log.e(TAG, "intercept failed", t);
            return text(500, "Internal error: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        }
        return super.shouldInterceptRequest(view, request);
    }

    // ═══════════════ الاتصال بالخادم البعيد (مشترك) ═══════════════

    /** نتيجة فتح اتصال: إما اتصال جاهز (بعد التحويلات) أو سبب الفشل. */
    private static final class Upstream {
        HttpURLConnection conn;
        int code;
        String finalUrl;
        String error;      // سبب الفشل بالعربية (للعرض للمستخدم)
        boolean blocked;   // تحويل إلى قارئ آخر
    }

    /**
     * يفتح الرابط متتبعاً التحويلات يدوياً (لمنع تحويل السورة إلى قارئ آخر).
     * عند الرفض (403/429/503) أو خطأ شبكة يعيد المحاولة مرة واحدة بهوية مختلفة.
     */
    private Upstream open(String target, String range, boolean probeOnly) {
        Upstream last = null;
        String[] agents = { uaWebView, UA_APP };
        for (int attempt = 0; attempt < agents.length; attempt++) {
            Upstream u = openOnce(target, range, probeOnly, agents[attempt]);
            if (u.conn != null && !(u.code == 403 || u.code == 429 || u.code == 503)) return u;
            if (u.blocked) return u;
            if (u.conn != null && attempt < agents.length - 1) { u.conn.disconnect(); u.conn = null; }
            last = u;
            Log.w(TAG, "attempt " + attempt + " failed for " + target + " → " + (u.error != null ? u.error : ("HTTP " + u.code)));
        }
        return last;
    }

    private Upstream openOnce(String target, String range, boolean probeOnly, String ua) {
        Upstream r = new Upstream();
        String current = target;
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(CONNECT_TIMEOUT_MS);
                c.setReadTimeout(READ_TIMEOUT_MS);
                c.setRequestMethod("GET");
                c.setRequestProperty("User-Agent", ua);
                c.setRequestProperty("Accept", "audio/mpeg, audio/ogg, audio/*, */*");
                c.setRequestProperty("Accept-Language", "ar,en;q=0.9");
                c.setRequestProperty("Accept-Encoding", "identity"); // صوت: لا ضغط (يحفظ Content-Length والتقديم)
                String ref = refererFor(current);
                if (ref != null) c.setRequestProperty("Referer", ref);
                if (probeOnly) c.setRequestProperty("Range", "bytes=0-1");
                else if (range != null) c.setRequestProperty("Range", range);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (loc == null) { r.error = "تحويل بلا عنوان من الخادم"; r.code = 502; return r; }
                    String next = new URL(new URL(current), loc).toString();
                    if (!isSafeUrl(next)) { r.error = "تحويل إلى عنوان غير آمن"; r.code = 400; return r; }
                    if (isCrossReciterRedirect(target, next)) {
                        r.blocked = true; r.code = 404; r.finalUrl = next;
                        r.error = "السورة غير متوفرة لهذا القارئ (الخادم يحوّلها لقارئ آخر)";
                        return r;
                    }
                    current = next;
                    continue;
                }
                if (code < 100 || code > 599) { c.disconnect(); r.code = 502; r.error = "رد غير صالح من الخادم (" + code + ")"; return r; }
                r.conn = c;
                r.code = code;
                r.finalUrl = current;
                if (code >= 400) r.error = httpReason(code);
                return r;
            }
            r.code = 508; r.error = "تحويلات كثيرة جداً";
        } catch (javax.net.ssl.SSLException e) {
            r.code = 502; r.error = "خطأ شهادة أمان SSL: " + e.getMessage();
        } catch (java.net.UnknownHostException e) {
            r.code = 502; r.error = "لا يوجد اتصال بالإنترنت أو تعذّر إيجاد الخادم";
        } catch (java.net.SocketTimeoutException e) {
            r.code = 504; r.error = "انتهت مهلة الاتصال بالخادم";
        } catch (Exception e) {
            r.code = 502; r.error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        return r;
    }

    private static String httpReason(int code) {
        switch (code) {
            case 403: return "الخادم رفض الطلب (403)";
            case 404: return "الملف غير موجود على الخادم (404)";
            case 410: return "الملف حُذف من الخادم (410)";
            case 416: return "نطاق غير صالح (416)";
            case 429: return "طلبات كثيرة — الخادم يطلب الانتظار (429)";
            default: return code >= 500 ? "عطل في الخادم البعيد (" + code + ")" : "HTTP " + code;
        }
    }

    // ═══════════════ /__media ═══════════════

    private WebResourceResponse handleMedia(WebResourceRequest request, String target) {
        if (target == null || !isSafeUrl(target)) return text(400, "Unsafe URL");
        boolean head = "HEAD".equalsIgnoreCase(request.getMethod());
        String range = header(request.getRequestHeaders(), "Range");
        Upstream u = open(target, head ? null : range, head);
        if (u == null || u.conn == null) {
            int code = u == null ? 502 : (u.code >= 400 ? u.code : 502);
            String err = u == null ? "unknown" : u.error;
            Log.w(TAG, "media failed " + target + " → " + code + " " + err);
            return errorResponse(code, err);
        }
        HttpURLConnection c = u.conn;
        try {
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "no-store");
            if (head) {
                // فحص التوفر: GET لبايتين ثم نُغلق — 200 للموجود، والرمز الأصلي لغيره
                int code = (u.code == 206 || u.code == 200) ? 200 : u.code;
                if (u.error != null) headers.put("X-Sakina-Error", headerSafe(u.error));
                c.disconnect();
                return new WebResourceResponse("audio/mpeg", null, code, reason(code), headers, new ByteArrayInputStream(new byte[0]));
            }
            copy(c, headers, "Content-Length");
            copy(c, headers, "Content-Range");
            copy(c, headers, "Accept-Ranges");
            if (u.error != null) headers.put("X-Sakina-Error", headerSafe(u.error));
            String type = c.getContentType();
            String mime = (type == null || type.isEmpty() || type.startsWith("application/octet") || type.startsWith("binary/"))
                ? "audio/mpeg" : type.split(";")[0].trim();
            InputStream rawBody = u.code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (rawBody == null) {
                c.disconnect();
                return new WebResourceResponse(mime, null, u.code, reason(u.code), headers, new ByteArrayInputStream(new byte[0]));
            }
            final AtomicBoolean disconnected = new AtomicBoolean(false);
            InputStream body = new FilterInputStream(rawBody) {
                @Override
                public void close() throws IOException {
                    try {
                        super.close();
                    } finally {
                        if (disconnected.compareAndSet(false, true)) {
                            c.disconnect();
                        }
                    }
                }
            };
            return new WebResourceResponse(mime, null, u.code, reason(u.code), headers, body);
        } catch (Exception e) {
            c.disconnect();
            Log.w(TAG, "media stream failed " + target, e);
            return errorResponse(502, e.getClass().getSimpleName() + ": " + e.getMessage());
        }
    }

    // ═══════════════ /__probe (تشخيص) ═══════════════

    private WebResourceResponse handleProbe(String target) {
        if (target == null || !isSafeUrl(target)) return json(400, "{\"ok\":false,\"error\":\"Unsafe URL\"}");
        long t0 = System.currentTimeMillis();
        Upstream u = open(target, null, true);
        long ms = System.currentTimeMillis() - t0;
        StringBuilder b = new StringBuilder("{");
        boolean ok = u != null && u.conn != null && (u.code == 200 || u.code == 206);
        b.append("\"ok\":").append(ok);
        b.append(",\"status\":").append(u == null ? 0 : u.code);
        b.append(",\"blocked\":").append(u != null && u.blocked);
        b.append(",\"ms\":").append(ms);
        if (u != null && u.finalUrl != null) b.append(",\"finalUrl\":").append(quote(u.finalUrl));
        if (u != null && u.conn != null) {
            b.append(",\"type\":").append(quote(nz(u.conn.getContentType())));
            b.append(",\"range\":").append(quote(nz(u.conn.getHeaderField("Content-Range"))));
            u.conn.disconnect();
        }
        if (u != null && u.error != null) b.append(",\"error\":").append(quote(u.error));
        b.append(",\"android\":").append(android.os.Build.VERSION.SDK_INT);
        b.append("}");
        return json(200, b.toString());
    }

    // ═══════════════ حفظ السور للاستماع دون إنترنت ═══════════════

    private static final ExecutorService CACHE_POOL = Executors.newFixedThreadPool(2);
    private static final Set<String> CACHE_JOBS = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private static final Map<String, String> CACHE_ERRORS = new ConcurrentHashMap<>();

    private File quranDir() {
        File d = new File(bridge.getContext().getFilesDir(), "quran");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static String safeName(String name) {
        if (name == null || name.isEmpty()) name = "surah.mp3";
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[^a-zA-Z0-9_\\-. \\u0600-\\u06FF]", "_");
        if (name.startsWith(".")) name = "_" + name;
        return name;
    }

    private WebResourceResponse cacheStatus(String name) {
        String n = safeName(name);
        File f = new File(quranDir(), n);
        if (f.exists()) return json(200, "{\"status\":\"cached\",\"size\":" + f.length() + "}");
        if (CACHE_JOBS.contains(n)) {
            File part = new File(f.getPath() + ".part");
            return json(200, "{\"status\":\"caching\",\"size\":" + (part.exists() ? part.length() : 0) + "}");
        }
        String err = CACHE_ERRORS.get(n);
        if (err != null) return json(200, "{\"status\":\"error\",\"error\":" + quote(err) + "}");
        return json(200, "{\"status\":\"new\"}");
    }

    private WebResourceResponse startCache(String target, String name) {
        if (target == null || !isSafeUrl(target)) return json(400, "{\"error\":\"Unsafe or missing URL\"}");
        final String n = safeName(name);
        final File out = new File(quranDir(), n);
        if (out.exists()) return json(200, "{\"status\":\"cached\"}");
        if (!CACHE_JOBS.add(n)) return json(202, "{\"status\":\"caching\"}");
        CACHE_ERRORS.remove(n);
        CACHE_POOL.execute(() -> {
            File part = new File(out.getPath() + ".part");
            try {
                Upstream u = open(target, null, false);
                if (u == null || u.conn == null || u.code != 200) {
                    String err = u == null ? "unknown" : (u.error != null ? u.error : "HTTP " + u.code);
                    if (u != null && u.conn != null) u.conn.disconnect();
                    CACHE_ERRORS.put(n, err);
                    Log.w(TAG, "cache failed " + target + " → " + err);
                    return;
                }
                long expected = u.conn.getContentLengthLong();
                long written = 0;
                try (InputStream in = u.conn.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int r;
                    while ((r = in.read(buf)) > 0) { fo.write(buf, 0, r); written += r; }
                } finally {
                    u.conn.disconnect();
                }
                if (written < 1024 || (expected > 0 && written != expected)) {
                    part.delete();
                    CACHE_ERRORS.put(n, "تنزيل غير مكتمل (" + written + " من " + expected + " بايت)");
                    return;
                }
                if (!part.renameTo(out)) { part.delete(); CACHE_ERRORS.put(n, "تعذّر حفظ الملف على الجهاز"); }
            } catch (Exception e) {
                part.delete();
                CACHE_ERRORS.put(n, e.getClass().getSimpleName() + ": " + e.getMessage());
                Log.w(TAG, "cache failed " + target, e);
            } finally {
                CACHE_JOBS.remove(n);
            }
        });
        return json(202, "{\"status\":\"caching\"}");
    }

    /** قائمة السور المحفوظة (اختيارياً ببادئة قارئ معيّن) مع أحجامها. */
    private WebResourceResponse cacheList(String prefix) {
        File[] files = quranDir().listFiles();
        StringBuilder b = new StringBuilder("{\"files\":[");
        long total = 0;
        int count = 0;
        if (files != null) {
            Arrays.sort(files);
            for (File f : files) {
                String n = f.getName();
                if (!n.endsWith(".mp3")) continue;
                if (prefix != null && !prefix.isEmpty() && !n.startsWith(safeName(prefix))) continue;
                if (count++ > 0) b.append(',');
                b.append("{\"name\":").append(quote(n)).append(",\"size\":").append(f.length()).append('}');
                total += f.length();
            }
        }
        b.append("],\"count\":").append(count).append(",\"bytes\":").append(total);
        b.append(",\"free\":").append(quranDir().getUsableSpace()).append('}');
        return json(200, b.toString());
    }

    private void cleanStalePartFiles() {
        try {
            File[] files = quranDir().listFiles();
            if (files == null) return;
            for (File f : files) {
                String n = f.getName();
                if (!n.endsWith(".part")) continue;
                String base = n.substring(0, n.length() - 5);
                if (!CACHE_JOBS.contains(base)) f.delete();
            }
        } catch (Throwable ignored) {}
    }

    /** حذف سورة محفوظة أو كل سور قارئ (بادئة). */
    private WebResourceResponse cacheDelete(String name, String prefix) {
        int deleted = 0;
        if (name != null && !name.isEmpty()) {
            String sn = safeName(name);
            File f = new File(quranDir(), sn);
            if (f.exists() && f.delete()) deleted++;
            if (!CACHE_JOBS.contains(sn)) {
                File part = new File(f.getPath() + ".part");
                if (part.exists()) part.delete();
            }
            CACHE_ERRORS.remove(sn);
        } else if (prefix != null && prefix.length() >= 8) {
            String p = safeName(prefix);
            File[] files = quranDir().listFiles();
            if (files != null) {
                for (File f : files) {
                    String fn = f.getName();
                    if (!fn.startsWith(p)) continue;
                    if (fn.endsWith(".part")) {
                        String base = fn.substring(0, fn.length() - 5);
                        if (!CACHE_JOBS.contains(base)) f.delete();
                    } else if (f.delete()) {
                        deleted++;
                    }
                }
            }
            for (String k : new java.util.ArrayList<>(CACHE_ERRORS.keySet())) {
                if (k.startsWith(p)) CACHE_ERRORS.remove(k);
            }
        }
        return json(200, "{\"deleted\":" + deleted + "}");
    }

    private WebResourceResponse serveCached(WebResourceRequest request, String name) {
        File f = new File(quranDir(), safeName(name));
        if (!f.exists()) return text(404, "Not cached");
        try {
            long len = f.length();
            Map<String, String> h = new HashMap<>();
            h.put("Accept-Ranges", "bytes");
            h.put("Cache-Control", "no-store");
            String range = header(request.getRequestHeaders(), "Range");
            if (range != null && range.startsWith("bytes=") && !range.contains(",")) {
                long start;
                long end;
                try {
                    String[] p = range.substring(6).split("-", 2);
                    if (p[0].trim().isEmpty()) {
                        long suffix = (p.length > 1 && !p[1].trim().isEmpty()) ? Long.parseLong(p[1].trim()) : -1;
                        if (suffix <= 0 || len == 0) {
                            h.put("Content-Range", "bytes */" + len);
                            return new WebResourceResponse("text/plain", "utf-8", 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                        }
                        start = Math.max(0, len - suffix);
                        end = len - 1;
                    } else {
                        start = Long.parseLong(p[0].trim());
                        end = (p.length > 1 && !p[1].trim().isEmpty()) ? Long.parseLong(p[1].trim()) : len - 1;
                    }
                } catch (NumberFormatException nfe) {
                    h.put("Content-Range", "bytes */" + len);
                    return new WebResourceResponse("text/plain", "utf-8", 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                }
                if (len == 0 || start < 0 || start >= len || end < start) {
                    h.put("Content-Range", "bytes */" + len);
                    return new WebResourceResponse("text/plain", "utf-8", 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                }
                end = Math.min(end, len - 1);
                final java.io.RandomAccessFile raf = new java.io.RandomAccessFile(f, "r");
                raf.seek(start);
                h.put("Content-Range", "bytes " + start + "-" + end + "/" + len);
                h.put("Content-Length", String.valueOf(end - start + 1));
                final long remaining = end - start + 1;
                InputStream in = new InputStream() {
                    long left = remaining;
                    @Override public int read() throws IOException { if (left <= 0) return -1; left--; return raf.read(); }
                    @Override public int read(byte[] b, int off, int l) throws IOException {
                        if (left <= 0) return -1;
                        int n = raf.read(b, off, (int) Math.min(l, left));
                        if (n > 0) left -= n;
                        return n;
                    }
                    @Override public void close() throws IOException { raf.close(); }
                };
                return new WebResourceResponse("audio/mpeg", null, 206, "Partial Content", h, in);
            }
            h.put("Content-Length", String.valueOf(len));
            return new WebResourceResponse("audio/mpeg", null, 200, "OK", h, new java.io.FileInputStream(f));
        } catch (Exception e) {
            return text(500, "Read error");
        }
    }

    // ═══════════════ عنوان المقطع في الإذاعات ═══════════════

    private WebResourceResponse handleIcy(String target) {
        if (target == null || !isSafeUrl(target)) return json(400, "{\"error\":\"Unsafe URL\"}");
        String current = target;
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(5000);
                c.setReadTimeout(5000);
                c.setRequestProperty("Icy-MetaData", "1");
                c.setRequestProperty("User-Agent", uaWebView);
                c.setRequestProperty("Referer", "https://backup.qurango.net/");
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (loc == null) break;
                    current = new URL(new URL(current), loc).toString();
                    if (!isSafeUrl(current)) return json(400, "{\"error\":\"Unsafe redirect\"}");
                    continue;
                }
                String name = nz(c.getHeaderField("icy-name"));
                String title = "";
                int metaInt = 0;
                try { metaInt = Integer.parseInt(nz(c.getHeaderField("icy-metaint")).trim()); } catch (NumberFormatException ignored) {}
                if (metaInt > 0 && metaInt < 1_000_000) {
                    try (InputStream in = c.getInputStream()) {
                        long skipped = 0;
                        byte[] skipBuf = new byte[8192];
                        while (skipped < metaInt) {
                            int n = in.read(skipBuf, 0, (int) Math.min(skipBuf.length, metaInt - skipped));
                            if (n < 0) break;
                            skipped += n;
                        }
                        int len = in.read() * 16;
                        if (len > 0) {
                            byte[] meta = new byte[len];
                            int got = 0;
                            while (got < len) {
                                int n = in.read(meta, got, len - got);
                                if (n < 0) break;
                                got += n;
                            }
                            Matcher m = Pattern.compile("StreamTitle='([^']*)'").matcher(new String(meta, 0, got, StandardCharsets.UTF_8));
                            if (m.find()) title = m.group(1).trim();
                        }
                    }
                }
                c.disconnect();
                return json(200, "{\"name\":" + quote(name) + ",\"title\":" + quote(title) + "}");
            }
        } catch (Exception ignored) {}
        return json(502, "{\"error\":\"Failed to connect\"}");
    }

    // ═══════════════ حماية ومنع التحويل إلى قارئ آخر ═══════════════

    private boolean isAppOrigin(Uri uri) {
        try {
            Uri app = Uri.parse(bridge.getLocalUrl());
            return app.getHost() != null && app.getHost().equalsIgnoreCase(uri.getHost())
                && app.getScheme() != null && app.getScheme().equalsIgnoreCase(uri.getScheme());
        } catch (Exception e) {
            return false;
        }
    }

    static boolean isSafeUrl(String u) {
        try {
            URL url = new URL(u);
            String proto = url.getProtocol();
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = url.getHost();
            if (host == null || host.isEmpty() || host.equalsIgnoreCase("localhost")) return false;
            if (host.matches("^[0-9.]+$") || host.contains(":")) {
                String cleanHost = host.replaceAll("^\\[|\\]$", "");
                InetAddress a = InetAddress.getByName(cleanHost);
                if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress()
                        || a.isAnyLocalAddress() || a.isMulticastAddress()) return false;
                byte[] addr = a.getAddress();
                if (addr.length == 4) {
                    int b0 = addr[0] & 0xFF, b1 = addr[1] & 0xFF;
                    if (b0 == 0 || b0 == 127 || b0 == 10) return false;
                    if (b0 == 172 && b1 >= 16 && b1 <= 31) return false;
                    if (b0 == 192 && b1 == 168) return false;
                    if (b0 == 169 && b1 == 254) return false;
                } else if (addr.length == 16) {
                    int b0 = addr[0] & 0xFF;
                    if ((b0 & 0xFE) == 0xFC) return false; // fc00::/7 ULA
                    if (b0 == 0xFE && (addr[1] & 0xC0) == 0x80) return false; // fe80::/10 link-local
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String[] mp3QuranSlug(String u) {
        try {
            URL url = new URL(u);
            String host = url.getHost().toLowerCase(Locale.ROOT);
            if (!host.endsWith("mp3quran.net")) return null;
            String[] parts = url.getPath().replaceAll("^/+", "").split("/");
            if (host.equals("cdn.mp3quran.net") && parts.length > 1 && parts[0].equals("audio")) {
                return new String[] { "cdn", parts[1].toLowerCase(Locale.ROOT) };
            }
            if (host.matches("^server\\d+\\.mp3quran\\.net$") && parts.length > 0 && !parts[0].isEmpty()) {
                return new String[] { "server", parts[0].toLowerCase(Locale.ROOT) };
            }
        } catch (Exception ignored) {}
        return null;
    }

    static boolean isCrossReciterRedirect(String from, String to) {
        String[] a = mp3QuranSlug(from);
        String[] b = mp3QuranSlug(to);
        if (a == null || b == null) return false;
        return !a[1].equals(b[1]);
    }

    private static String refererFor(String u) {
        try {
            String host = new URL(u).getHost().toLowerCase(Locale.ROOT);
            if (host.endsWith("mp3quran.net")) return "https://www.mp3quran.net/";
            if (host.endsWith("archive.org")) return "https://archive.org/";
            if (host.endsWith("qurango.net")) return "https://backup.qurango.net/";
        } catch (Exception ignored) {}
        return null;
    }

    // ═══════════════ أدوات ═══════════════

    private static String header(Map<String, String> h, String name) {
        if (h == null) return null;
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }

    private static void copy(HttpURLConnection c, Map<String, String> out, String name) {
        String v = c.getHeaderField(name);
        if (v != null) out.put(name, v);
    }

    private static String nz(String s) { return s == null ? "" : s; }

    /** ترويسات HTTP لا تقبل إلا ASCII: نرمّز الرسالة العربية. */
    private static String headerSafe(String s) {
        try { return java.net.URLEncoder.encode(nz(s), "UTF-8"); } catch (Exception e) { return "error"; }
    }

    private static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char ch : nz(s).toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch < 0x20) b.append(String.format(Locale.ROOT, "\\u%04x", (int) ch));
            else b.append(ch);
        }
        return b.append('"').toString();
    }

    private static String reason(int code) {
        switch (code) {
            case 200: return "OK";
            case 202: return "Accepted";
            case 206: return "Partial Content";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 416: return "Range Not Satisfiable";
            case 502: return "Bad Gateway";
            case 504: return "Gateway Timeout";
            default: return code >= 400 ? "Error" : "OK";
        }
    }

    private static WebResourceResponse errorResponse(int code, String err) {
        if (code < 400 || code > 599) code = 502;
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        h.put("Access-Control-Allow-Origin", "*");
        h.put("X-Sakina-Error", headerSafe(err));
        return new WebResourceResponse("text/plain", "utf-8", code, reason(code), h,
            new ByteArrayInputStream(nz(err).getBytes(StandardCharsets.UTF_8)));
    }

    private static WebResourceResponse text(int code, String msg) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", code, reason(code), h,
            new ByteArrayInputStream(msg.getBytes(StandardCharsets.UTF_8)));
    }

    private static WebResourceResponse json(int code, String body) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("application/json", "utf-8", code, reason(code), h,
            new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
}
