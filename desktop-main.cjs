"use strict";

const { app, BrowserWindow, dialog, shell, session, Tray, Menu, nativeImage, screen } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const APP_ID = "com.sakina.app";
const PORT = 8767;
const HOST = "127.0.0.1";
const START_URL = `http://${HOST}:${PORT}/`;
let mainWindow = null;
let serverProcess = null;
let isQuitting = false;

app.setAppUserModelId(APP_ID);

// ── أداء وموثوقية المواقيت ──
// منع Chromium من تأخير المؤقتات عند تصغير النافذة أو إخفائها (حتى لا يتأخر الأذان)،
// والسماح بتشغيل الصوت تلقائياً (الأذان/التلاوة) دون نقرة مسبقة.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-features", "IntensiveWakeUpThrottling,CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("disk-cache-size", String(150 * 1024 * 1024));

let tray = null;
let serverRestarts = 0;

const SPLASH_HTML = "data:text/html;charset=utf-8," + encodeURIComponent(
  '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#07151e;color:#e8d9a8;font-family:Segoe UI,Tahoma,sans-serif">' +
  '<div style="font-size:54px">🕌</div><div style="font-size:26px;margin-top:10px">سَكينة</div><div style="font-size:14px;opacity:.7;margin-top:6px">جارٍ التحميل…</div></body>'
);

const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
function loadWindowState() {
  const fallback = { width: 1440, height: 900 };
  try {
    const st = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    if (!st || !(st.width >= 1024) || !(st.height >= 700)) return fallback;
    if (Number.isFinite(st.x) && Number.isFinite(st.y)) {
      const visible = screen.getAllDisplays().some((d) => {
        const a = d.workArea;
        return st.x < a.x + a.width - 50 && st.x + st.width > a.x + 50 && st.y < a.y + a.height - 50 && st.y + 100 > a.y;
      });
      if (!visible) return { width: st.width, height: st.height };
    }
    return st;
  } catch (_) { return fallback; }
}
let saveTimer = null;
function saveWindowState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || mainWindow.isFullScreen()) return;
    try { fs.writeFileSync(stateFile(), JSON.stringify(mainWindow.getBounds())); } catch (_) {}
  }, 500);
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icons", "sakina.ico")));
    tray.setToolTip("سكينة — مواقيتك بهدوء");
    const build = () => Menu.buildFromTemplate([
      { label: "فتح سكينة", click: showMainWindow },
      { type: "separator" },
      {
        label: "التشغيل مع ويندوز",
        type: "checkbox",
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--hidden"] }),
      },
      { type: "separator" },
      { label: "إنهاء (إيقاف الأذان)", click: () => { isQuitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(build());
    tray.on("click", showMainWindow);
    tray.on("right-click", () => tray.setContextMenu(build()));
  } catch (_) { tray = null; }
}

function waitForServer(timeoutMs = 20000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tryRequest = () => {
      const request = http.get(START_URL, (response) => {
        response.resume();
        if (response.statusCode >= 200 && response.statusCode < 500) return resolve();
        retry();
      });
      request.setTimeout(1500, () => request.destroy());
      request.on("error", retry);
      function retry() {
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error("تعذر بدء الخادم المحلي للتطبيق خلال المهلة المحددة."));
        } else {
          setTimeout(tryRequest, 100);
        }
      }
    };
    tryRequest();
  });
}

function startLocalServer() {
  const serverScript = app.isPackaged
    ? path.join(process.resourcesPath, "app.asar", "server.js")
    : path.join(__dirname, "server.js");
  const userContent = path.join(app.getPath("userData"), "content");
  fs.mkdirSync(userContent, { recursive: true });
  const serverLog = fs.openSync(path.join(userContent, "server.log"), "a");
  serverProcess = spawn(process.execPath, [serverScript], {
    cwd: app.isPackaged ? process.resourcesPath : __dirname,
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      ATHANY_PORT: String(PORT),
      ATHANY_DATA_DIR: userContent,
    },
    stdio: ["ignore", serverLog, serverLog],
  });
  serverProcess.on("exit", (code) => {
    try { fs.closeSync(serverLog); } catch (_) {}
    if (isQuitting || code === 0) return;
    if (serverRestarts < 3) {
      serverRestarts += 1;
      setTimeout(startLocalServer, 1000);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox("توقف خادم سكينة", "توقف خادم التطبيق المحلي بشكل غير متوقع. أغلق التطبيق ثم أعد تشغيله.");
    }
  });
}

async function createMainWindow() {
  const ws = loadWindowState();
  mainWindow = new BrowserWindow({
    width: ws.width,
    height: ws.height,
    ...(Number.isFinite(ws.x) && Number.isFinite(ws.y) ? { x: ws.x, y: ws.y } : {}),
    minWidth: 1024,
    minHeight: 700,
    show: false,
    fullscreenable: true,
    autoHideMenuBar: true,
    backgroundColor: "#07151e",
    title: "سكينة — مواقيتك بهدوء",
    icon: path.join(__dirname, "icons", "sakina.ico"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // يظل Node معزولاً عبر contextIsolation وnodeIntegration:false، بينما
      // نترك renderer غير sandboxed لتفادي منع Chromium لالتقاط أجهزة الصوت
      // في بعض إصدارات Windows/Electron.
      sandbox: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  mainWindow.on("resize", saveWindowState);
  mainWindow.on("move", saveWindowState);
  // الإغلاق يخفي النافذة في شريط المهام ليبقى الأذان والتنبيهات تعمل؛ الإنهاء من القائمة بجوار الساعة
  mainWindow.on("close", (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  const notifyFullscreenState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isFs = Boolean(mainWindow.isFullScreen());
    mainWindow.webContents.executeJavaScript(
      `window.__sakinaElectronFullscreen = ${isFs}; window.dispatchEvent(new CustomEvent("sakina-fullscreen-change", { detail: { fullScreen: ${isFs} } }));`
    ).catch(() => {});
  };
  mainWindow.on("enter-full-screen", notifyFullscreenState);
  mainWindow.on("leave-full-screen", notifyFullscreenState);
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "sakina://toggle-fullscreen" || url.endsWith("/__toggle-fullscreen")) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      }
      return { action: "deny" };
    }
    if (/^(https?:\/\/|ms-settings:)/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (/^ms-settings:/i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
      return;
    }
    if (!url.startsWith(START_URL)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  const startHidden = process.argv.includes("--hidden");
  mainWindow.once("ready-to-show", () => { if (!startHidden) mainWindow.show(); });
  mainWindow.loadURL(SPLASH_HTML).catch(() => {});

  try {
    await waitForServer();
    await mainWindow.loadURL(START_URL);
  } catch (error) {
    dialog.showErrorBox("تعذر تشغيل سكينة", `${error.message}\n\nتأكد من أن المنفذ ${PORT} غير مستخدم ثم أعد المحاولة.`);
    app.quit();
  }
}

function configureMediaPermissions() {
  const allowedOrigins = new Set([new URL(START_URL).origin, `http://${HOST}:${PORT}`]);
  const isLocalApp = (origin) => {
    if (!origin) return true;
    try { return allowedOrigins.has(new URL(origin).origin); } catch (_) { return false; }
  };
  const isAllowedPermission = (permission) => (
    permission === "media" ||
    permission === "microphone" ||
    permission === "fullscreen" ||
    permission === "notifications" ||
    permission === "geolocation"
  );
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return isAllowedPermission(permission) && isLocalApp(requestingOrigin);
  });
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(isAllowedPermission(permission));
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", showMainWindow);

  app.whenReady().then(() => {
    configureMediaPermissions();
    startLocalServer();
    createTray();
    createMainWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && (isQuitting || !tray)) app.quit();
  });

  app.on("session-end", () => { isQuitting = true; });
  app.on("before-quit", () => {
    isQuitting = true;
    if (serverProcess && !serverProcess.killed) serverProcess.kill();
  });
}
