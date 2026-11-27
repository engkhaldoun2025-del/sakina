package com.sakina.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * وكيل الصوت الأصلي لنسخة أندرويد — المقابل لمسارَي /proxy و/icecast-meta في server.js.
 *
 *   /__media?u=<url>  يمرّر الصوت (السور والإذاعات) من عنوان التطبيق نفسه:
 *                     - فيعمل محلل الترددات والمعادل (Web Audio) دون أن يكتم المتصفح الصوت؛
 *                     - ويمنع تحويل mp3quran لسورة غير متوفرة إلى قارئ آخر (يُسمع صوت قارئ غير المكتوب)؛
 *                     - مع دعم التقديم والتأخير (Range) والبث المباشر.
 *   /__icy?u=<url>    يقرأ عنوان المقطع الحالي من بث الإذاعة (Icecast StreamTitle).
 */
public class SakinaWebViewClient extends BridgeWebViewClient {

    private static final int TIMEOUT_MS = 15000;
    private static final int MAX_REDIRECTS = 5;
    private static final String UA =
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

    private final Bridge bridge;

    public SakinaWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if (path != null && isAppOrigin(uri) && !request.isForMainFrame()) {
            if (path.equals("/__media")) return handleMedia(request, uri.getQueryParameter("u"));
            if (path.equals("/__icy")) return handleIcy(uri.getQueryParameter("u"));
            if (path.equals("/__cache")) return startCache(uri.getQueryParameter("u"), uri.getQueryParameter("name"));
            if (path.equals("/__cachestatus")) return cacheStatus(uri.getQueryParameter("name"));
            if (path.startsWith("/quran/")) return serveCached(request, uri.getLastPathSegment());
        }
        return super.shouldInterceptRequest(view, request);
    }

    // ── حفظ السور للاستماع دون إنترنت (مثل /cache-audio و/download-status و/quran/ في server.js) ──
    private static final java.util.concurrent.ExecutorService CACHE_POOL = java.util.concurrent.Executors.newFixedThreadPool(2);
    private static final java.util.Set<String> CACHE_JOBS = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<>());

    private java.io.File quranDir() {
        java.io.File d = new java.io.File(bridge.getContext().getFilesDir(), "quran");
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
        String status = new java.io.File(quranDir(), n).exists() ? "cached" : CACHE_JOBS.contains(n) ? "caching" : "new";
        return json(200, "{\"status\":\"" + status + "\"}");
    }

    private WebResourceResponse startCache(String target, String name) {
        if (target == null || !isSafeUrl(target)) return json(400, "{\"error\":\"Unsafe or missing URL\"}");
        final String n = safeName(name);
        final java.io.File out = new java.io.File(quranDir(), n);
        if (out.exists()) return json(200, "{\"status\":\"cached\"}");
        if (!CACHE_JOBS.add(n)) return json(202, "{\"status\":\"caching\"}");
        CACHE_POOL.execute(() -> {
            java.io.File part = new java.io.File(out.getPath() + ".part");
            try {
                String current = target;
                for (int i = 0; i <= MAX_REDIRECTS; i++) {
                    HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(TIMEOUT_MS);
                    c.setReadTimeout(60000);
                    c.setRequestProperty("User-Agent", UA);
                    String ref = refererFor(current);
                    if (ref != null) c.setRequestProperty("Referer", ref);
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = c.getHeaderField("Location");
                        c.disconnect();
                        if (loc == null) return;
                        String next = new URL(new URL(current), loc).toString();
                        if (!isSafeUrl(next) || isCrossReciterRedirect(target, next)) return; // لا نحفظ صوت قارئ آخر
                        current = next;
                        continue;
                    }
                    if (code != 200) { c.disconnect(); return; }
                    try (InputStream in = c.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(part)) {
                        byte[] buf = new byte[64 * 1024];
                        int r;
                        while ((r = in.read(buf)) > 0) fo.write(buf, 0, r);
                    }
                    c.disconnect();
                    if (!part.renameTo(out)) part.delete();
                    return;
                }
            } catch (Exception e) {
                part.delete();
            } finally {
                CACHE_JOBS.remove(n);
            }
        });
        return json(202, "{\"status\":\"caching\"}");
    }

    private WebResourceResponse serveCached(WebResourceRequest request, String name) {
        java.io.File f = new java.io.File(quranDir(), safeName(name));
        if (!f.exists()) return text(404, "Not cached");
        try {
            long len = f.length();
            Map<String, String> h = new HashMap<>();
            h.put("Accept-Ranges", "bytes");
            h.put("Cache-Control", "no-store");
            String range = header(request.getRequestHeaders(), "Range");
            java.io.RandomAccessFile raf = new java.io.RandomAccessFile(f, "r");
            if (range != null && range.startsWith("bytes=")) {
                String[] p = range.substring(6).split("-", 2);
                long start = p[0].isEmpty() ? 0 : Long.parseLong(p[0].trim());
                long end = (p.length > 1 && !p[1].trim().isEmpty()) ? Long.parseLong(p[1].trim()) : len - 1;
                if (start >= len) { raf.close(); return text(416, "Range Not Satisfiable"); }
                end = Math.min(end, len - 1);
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
            raf.close();
            h.put("Content-Length", String.valueOf(len));
            return new WebResourceResponse("audio/mpeg", null, 200, "OK", h, new java.io.FileInputStream(f));
        } catch (Exception e) {
            return text(500, "Read error");
        }
    }

    private boolean isAppOrigin(Uri uri) {
        try {
            Uri app = Uri.parse(bridge.getLocalUrl());
            return app.getHost() != null && app.getHost().equalsIgnoreCase(uri.getHost())
                && app.getScheme() != null && app.getScheme().equalsIgnoreCase(uri.getScheme());
        } catch (Exception e) {
            return false;
        }
    }

    // ── حماية: لا عناوين داخلية (مثل isSafeUrl في server.js) ──
    static boolean isSafeUrl(String u) {
        try {
            URL url = new URL(u);
            String proto = url.getProtocol();
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = url.getHost();
            if (host == null || host.isEmpty() || host.equalsIgnoreCase("localhost")) return false;
            if (host.matches("^[0-9.]+$") || host.contains(":")) {
                InetAddress a = InetAddress.getByName(host);
                if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress() || a.isAnyLocalAddress()) return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // ── منع التحويل إلى قارئ آخر (مثل isCrossReciterRedirect في server.js) ──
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
        return a[0].equals("cdn") && b[0].equals("cdn") && !a[1].equals(b[1]);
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

    private WebResourceResponse handleMedia(WebResourceRequest request, String target) {
        if (target == null || !isSafeUrl(target)) return text(400, "Unsafe URL");
        String method = "HEAD".equalsIgnoreCase(request.getMethod()) ? "HEAD" : "GET";
        String range = header(request.getRequestHeaders(), "Range");
        String current = target;
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(TIMEOUT_MS);
                c.setReadTimeout(TIMEOUT_MS * 2);
                c.setRequestMethod(method);
                c.setRequestProperty("User-Agent", UA);
                c.setRequestProperty("Accept", "audio/mpeg, audio/ogg, audio/*, */*");
                c.setRequestProperty("Accept-Language", "ar,en;q=0.9");
                String ref = refererFor(current);
                if (ref != null) c.setRequestProperty("Referer", ref);
                if (range != null) c.setRequestProperty("Range", range);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (loc == null) return text(502, "Redirect without location");
                    String next = new URL(new URL(current), loc).toString();
                    if (!isSafeUrl(next)) return text(400, "Unsafe redirect");
                    if (isCrossReciterRedirect(target, next)) return text(404, "Surah not available for this reciter");
                    current = next;
                    continue;
                }
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Cache-Control", "no-store");
                copy(c, headers, "Content-Length");
                copy(c, headers, "Content-Range");
                copy(c, headers, "Accept-Ranges");
                String type = c.getContentType();
                String mime = type == null ? "audio/mpeg" : type.split(";")[0].trim();
                InputStream body;
                if ("HEAD".equals(method)) {
                    body = new ByteArrayInputStream(new byte[0]);
                    c.disconnect();
                } else {
                    body = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (body == null) body = new ByteArrayInputStream(new byte[0]);
                }
                return new WebResourceResponse(mime, null, code, reason(code), headers, body);
            }
            return text(508, "Too many redirects");
        } catch (IOException e) {
            return text(502, "Proxy error");
        }
    }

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
                c.setRequestProperty("User-Agent", UA);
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
        } catch (IOException ignored) {}
        return json(502, "{\"error\":\"Failed to connect\"}");
    }

    // ── أدوات ──
    private static String header(Map<String, String> h, String name) {
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }

    private static void copy(HttpURLConnection c, Map<String, String> out, String name) {
        String v = c.getHeaderField(name);
        if (v != null) out.put(name, v);
    }

    private static String nz(String s) { return s == null ? "" : s; }

    private static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch < 0x20) b.append(String.format(Locale.ROOT, "\\u%04x", (int) ch));
            else b.append(ch);
        }
        return b.append('"').toString();
    }

    private static String reason(int code) {
        switch (code) {
            case 200: return "OK";
            case 206: return "Partial Content";
            case 404: return "Not Found";
            case 416: return "Range Not Satisfiable";
            default: return code >= 400 ? "Error" : "OK";
        }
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
