# Sakina for Android (Capacitor)

The Android app reuses the web app from the parent folder unchanged. There is no local Node server on Android, so `shim/android-shim.js` is injected first into every page and emulates `server.js` inside the WebView:

| Local route | On Android |
|---|---|
| `/proxy?url=…` | direct request (CapacitorHttp, no CORS) |
| `/api/reciters`, `/api/radios`, `/api/ayat-timing` | MP3Quran API |
| `/api/tafseer/<book>/<sura>`, `/status`, `/download` | bundled files, else [sakina-tafaseer](https://github.com/engkhaldoun2025-del/sakina-tafaseer), cached with the Cache API |
| `/download-status`, `/cache-audio`, `/icecast-meta` | neutral replies (audio streams directly) |

It also schedules the adhan as **local notifications** (one channel per adhan voice, sounds in `res/raw`) from the monthly calendar the app saves in `localStorage`, fetching next month in advance, and disables in-page adhan playback so it doesn't play twice.

## Build

Requirements: Node 22+, JDK 21, Android SDK (platform 36, build-tools 36).

```bat
npm install
npm run build:apk      :: or double-click بناء_اندرويد.bat
```

Output: `../نسخة_اندرويد/Sakina-<version>.apk` (debug-signed).

Steps: `scripts/prepare-www.cjs` copies the web files into `www/`, injects the shim and copies the adhan sounds; `npx cap sync android`; `scripts/build-apk.cjs` runs Gradle. Because Java and `cmd.exe` mishandle the Arabic project path, the build runs through an ASCII junction at `%LOCALAPPDATA%\SakinaBuild\android-app`.

Icons/splash screens: `scripts/make-icons.ps1` (from `../icons`).
