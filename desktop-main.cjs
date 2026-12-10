"use strict";

const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  powerSaveBlocker,
  screen,
  session,
  shell,
  Tray,
} = require("electron");
const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const APP_ID = "com.sakina.app";
const PORT = 8767;
const HOST = "127.0.0.1";
const START_URL = `http://${HOST}:${PORT}/`;
const LOGIN_ARGS = ["--hidden"];
const PORT_CONFLICT_EXIT_CODE = 42;
const MAX_SERVER_LOG_BYTES = 1024 * 1024;
const INSTANCE_TOKEN = crypto.randomBytes(24).toString("hex");

let mainWindow = null;
let serverProcess = null;
let isQuitting = false;
let serverShuttingDown = false;
let serverExitedPortConflict = false;
let playbackBlockerId = null;
let tray = null;
let serverRestarts = 0;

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
  } catch (_) {
    return fallback;
  }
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

function stopPlaybackBlocker() {
  if (playbackBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(playbackBlockerId)) {
        powerSaveBlocker.stop(playbackBlockerId);
      }
    } catch (_) {}
    playbackBlockerId = null;
  }
}

function setPlaybackPowerBlocker(active) {
  if (active) {
    if (playbackBlockerId === null || !powerSaveBlocker.isStarted(playbackBlockerId)) {
      playbackBlockerId = powerSaveBlocker.start("prevent-app-suspension");
    }
  } else {
    stopPlaybackBlocker();
  }
}

function isLoginItemEnabled() {
  return Boolean(app.getLoginItemSettings({ args: LOGIN_ARGS }).openAtLogin);
}

// ── الأذان والجهاز مقفل ──
// قفل الشاشة (Win+L) وإطفاؤها لا يوقفان سكينة، لكن «السكون التلقائي» يوقف كل شيء حتى يستيقظ الجهاز.
// لذلك نمنع السكون التلقائي ما دام الشاحن موصولاً (الشاشة تنطفئ والجهاز يُقفل كالمعتاد)،
// ونتركه لويندوز على البطارية حفاظاً على الشحن. الإعداد في قائمة الأيقونة بجوار الساعة.
const desktopSettingsFile = () => path.join(app.getPath("userData"), "desktop-settings.json");
function loadDesktopSettings() {
  try { return Object.assign({ keepAwake: true }, JSON.parse(fs.readFileSync(desktopSettingsFile(), "utf8"))); }
  catch (_) { return { keepAwake: true }; }
}
function saveDesktopSettings(next) {
  try { fs.writeFileSync(desktopSettingsFile(), JSON.stringify(next, null, 2)); } catch (_) {}
}
let desktopSettings = null;
let idleBlockerId = null;
function updateIdleBlocker() {
  const want = Boolean(desktopSettings && desktopSettings.keepAwake) && !powerMonitor.isOnBatteryPower();
  const running = idleBlockerId !== null && powerSaveBlocker.isStarted(idleBlockerId);
  if (want && !running) idleBlockerId = powerSaveBlocker.start("prevent-app-suspension");
  if (!want && running) { powerSaveBlocker.stop(idleBlockerId); idleBlockerId = null; }
}
function stopIdleBlocker() {
  try { if (idleBlockerId !== null && powerSaveBlocker.isStarted(idleBlockerId)) powerSaveBlocker.stop(idleBlockerId); } catch (_) {}
  idleBlockerId = null;
}
// التشغيل مع ويندوز مفعّل افتراضياً مرة واحدة (للنسخة المثبّتة فقط) ليبقى الأذان بعد إعادة التشغيل
function enableAutostartOnFirstRun() {
  if (!app.isPackaged || desktopSettings.autostartInitialized) return;
  // نسخة البناء التجريبية (release\win-unpacked) ليست تثبيتاً: لا نسجّلها للتشغيل مع ويندوز
  if (/[\\/]win-unpacked[\\/]/i.test(process.execPath)) return;
  try { app.setLoginItemSettings({ openAtLogin: true, args: LOGIN_ARGS }); } catch (_) {}
  desktopSettings.autostartInitialized = true;
  saveDesktopSettings(desktopSettings);
}

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icons", "sakina.ico")));
    tray.setToolTip("سكينة — مواقيتك بهدوء");
    const buildMenu = () => Menu.buildFromTemplate([
      { label: "فتح سكينة", click: showMainWindow },
      { type: "separator" },
      {
        label: "التشغيل مع ويندوز",
        type: "checkbox",
        checked: isLoginItemEnabled(),
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, args: LOGIN_ARGS });
          if (tray) tray.setContextMenu(buildMenu());
        },
      },
      {
        label: "منع السكون التلقائي ليؤذّن في وقته (مع الشاحن)",
        type: "checkbox",
        checked: Boolean(desktopSettings && desktopSettings.keepAwake),
        click: (item) => {
          desktopSettings.keepAwake = item.checked;
          saveDesktopSettings(desktopSettings);
          updateIdleBlocker();
          if (tray) tray.setContextMenu(buildMenu());
        },
      },
      { type: "separator" },
      { label: "إنهاء (إيقاف الأذان)", click: () => { isQuitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(buildMenu());
    tray.on("click", showMainWindow);
  } catch (_) {
    tray = null;
  }
}

function checkHealthOnce() {
  return new Promise((resolve, reject) => {
    const healthUrl = `${START_URL}api/health?token=${encodeURIComponent(INSTANCE_TOKEN)}`;
    const request = http.get(healthUrl, (response) => {
      const chunks = [];
      response.on("data", (c) => chunks.push(c));
      response.on("end", () => {
        if (response.statusCode !== 200) {
          return reject(new Error(`HTTP ${response.statusCode}`));
        }
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (payload && payload.ok === true && payload.app === "sakina" && payload.tokenMatch === true) {
            return resolve();
          }
          reject(new Error("Invalid health payload"));
        } catch (err) {
          reject(err);
        }
      });
    });
    request.setTimeout(1500, () => request.destroy(new Error("Health check timeout")));
    request.on("error", reject);
  });
}

function waitForServer(timeoutMs = 20000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tryRequest = () => {
      if (serverExitedPortConflict) {
        return reject(new Error(`المنفذ ${PORT} مشغول بتطبيق آخر بالفعل.`));
      }
      checkHealthOnce().then(resolve, () => {
        if (serverExitedPortConflict) {
          return reject(new Error(`المنفذ ${PORT} مشغول بتطبيق آخر بالفعل.`));
        }
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error("تعذر بدء الخادم المحلي للتطبيق خلال المهلة المحددة."));
        } else {
          setTimeout(tryRequest, 100);
        }
      });
    };
    tryRequest();
  });
}

function openRotatedServerLog(userContent) {
  const logPath = path.join(userContent, "server.log");
  try {
    const stat = fs.statSync(logPath);
    if (stat.size > MAX_SERVER_LOG_BYTES) {
      const oldPath = path.join(userContent, "server.log.old");
      try { fs.unlinkSync(oldPath); } catch (_) {}
      fs.renameSync(logPath, oldPath);
    }
  } catch (_) {}
  return fs.openSync(logPath, "a");
}

function startLocalServer() {
  const serverScript = app.isPackaged
    ? path.join(process.resourcesPath, "app.asar", "server.js")
    : path.join(__dirname, "server.js");
  const userContent = path.join(app.getPath("userData"), "content");
  fs.mkdirSync(userContent, { recursive: true });
  const serverLog = openRotatedServerLog(userContent);
  let logClosed = false;
  const closeLog = () => {
    if (logClosed) return;
    logClosed = true;
    try { fs.closeSync(serverLog); } catch (_) {}
  };

  serverExitedPortConflict = false;
  serverProcess = spawn(process.execPath, [serverScript], {
    cwd: app.isPackaged ? process.resourcesPath : __dirname,
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      ATHANY_PORT: String(PORT),
      ATHANY_DATA_DIR: userContent,
      SAKINA_INSTANCE_TOKEN: INSTANCE_TOKEN,
    },
    stdio: ["ignore", serverLog, serverLog],
  });

  serverProcess.on("error", () => {
    closeLog();
    if (isQuitting) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox("تعذر تشغيل خادم سكينة", "حدث خطأ أثناء تشغيل الخادم المحلي للتطبيق.");
    }
  });

  serverProcess.on("exit", (code) => {
    closeLog();
    if (isQuitting || code === 0) return;
    if (code === PORT_CONFLICT_EXIT_CODE) {
      serverExitedPortConflict = true;
      return;
    }
    if (serverRestarts < 3) {
      serverRestarts += 1;
      setTimeout(startLocalServer, 1000);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox("توقف خادم سكينة", "توقف خادم التطبيق المحلي بشكل غير متوقع. أغلق التطبيق ثم أعد تشغيله.");
    }
  });
}

function shutdownLocalServerGracefully() {
  return new Promise((resolve) => {
    if (!serverProcess || serverProcess.killed || serverProcess.exitCode !== null) {
      return resolve();
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const forceKill = () => {
      try {
        if (serverProcess && !serverProcess.killed && serverProcess.exitCode === null) {
          serverProcess.kill();
        }
      } catch (_) {}
      finish();
    };
    const timer = setTimeout(forceKill, 1000);
    serverProcess.once("exit", finish);

    const req = http.request({
      hostname: HOST,
      port: PORT,
      path: "/api/shutdown",
      method: "POST",
      headers: { "X-Sakina-Token": INSTANCE_TOKEN },
      timeout: 600,
    }, (res) => {
      res.resume();
    });
    req.on("timeout", () => req.destroy());
    req.on("error", forceKill);
    req.end();
  });
}

function createSecureWebPreferences() {
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    backgroundThrottling: false,
    spellcheck: false,
    preload: path.join(__dirname, "preload.cjs"),
  };
}

function attachWindowNavigationHandlers(win) {
  const notifyFullscreenState = () => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send("sakina:fullscreen-change", Boolean(win.isFullScreen()));
  };
  win.on("enter-full-screen", notifyFullscreenState);
  win.on("leave-full-screen", notifyFullscreenState);

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      if (!win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(START_URL)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 1200,
          height: 820,
          minWidth: 800,
          minHeight: 600,
          autoHideMenuBar: true,
          backgroundColor: "#0B1124",
          title: "سكينة",
          icon: path.join(__dirname, "icons", "sakina.ico"),
          webPreferences: createSecureWebPreferences(),
        },
      };
    }
    if (/^(https?:\/\/|ms-settings:)/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("did-create-window", (childWin) => {
    attachWindowNavigationHandlers(childWin);
  });

  win.webContents.on("will-navigate", (event, url) => {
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
}

function isValidIpcSender(event) {
  const url = event && event.senderFrame && event.senderFrame.url;
  return typeof url === "string" && url.startsWith(START_URL);
}

function registerIpcHandlers() {
  ipcMain.handle("sakina:toggle-fullscreen", (event) => {
    if (!isValidIpcSender(event)) return false;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return false;
    const nextState = !win.isFullScreen();
    win.setFullScreen(nextState);
    return nextState;
  });

  ipcMain.handle("sakina:show-window", (event) => {
    if (!isValidIpcSender(event)) return false;
    showMainWindow();
    return true;
  });

  ipcMain.on("sakina:playback-active", (event, active) => {
    if (!isValidIpcSender(event)) return;
    setPlaybackPowerBlocker(Boolean(active));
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
    webPreferences: createSecureWebPreferences(),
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
  mainWindow.on("closed", stopPlaybackBlocker);

  attachWindowNavigationHandlers(mainWindow);

  const startHidden = process.argv.includes("--hidden");
  mainWindow.once("ready-to-show", () => { if (!startHidden) mainWindow.show(); });
  mainWindow.loadURL(SPLASH_HTML).catch(() => {});

  try {
    await waitForServer();
    await mainWindow.loadURL(START_URL);
  } catch (error) {
    dialog.showErrorBox("تعذر تشغيل سكينة", `${error.message}\n\nتأكد من أن المنفذ ${PORT} غير مستخدم ثم أعد المحاولة.`);
    isQuitting = true;
    app.quit();
  }
}

function configureMediaPermissions() {
  const allowedOrigins = new Set([new URL(START_URL).origin]);
  const isLocalApp = (urlOrOrigin) => {
    if (!urlOrOrigin || typeof urlOrOrigin !== "string") return false;
    try {
      return allowedOrigins.has(new URL(urlOrOrigin).origin);
    } catch (_) {
      return false;
    }
  };
  const isAllowedPermission = (permission, details) => {
    if (permission === "media") {
      const types = details && Array.isArray(details.mediaTypes) ? details.mediaTypes : null;
      const single = details && typeof details.mediaType === "string" ? details.mediaType : null;
      if (types) return types.length > 0 && types.every((t) => t === "audio");
      if (single) return single === "audio" || single === "unknown";
      return true;
    }
    return (
      permission === "fullscreen" ||
      permission === "notifications" ||
      permission === "geolocation" ||
      permission === "screen-wake-lock"
    );
  };
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
    return isLocalApp(requestingOrigin) && isAllowedPermission(permission, details);
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const reqUrl = (details && details.requestingUrl) || (webContents && webContents.getURL()) || "";
    callback(isLocalApp(reqUrl) && isAllowedPermission(permission, details));
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", showMainWindow);

  app.whenReady().then(() => {
    desktopSettings = loadDesktopSettings();
    enableAutostartOnFirstRun();
    updateIdleBlocker();
    powerMonitor.on("on-ac", updateIdleBlocker);
    powerMonitor.on("on-battery", updateIdleBlocker);
    configureMediaPermissions();
    registerIpcHandlers();
    startLocalServer();
    createTray();
    createMainWindow();

    const notifyResume = () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("sakina:system-resume");
      }
    };
    powerMonitor.on("resume", notifyResume);
    powerMonitor.on("unlock-screen", notifyResume);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && (isQuitting || !tray)) app.quit();
  });

  app.on("query-session-end", () => { isQuitting = true; });
  app.on("session-end", () => { isQuitting = true; });
  app.on("before-quit", (event) => {
    isQuitting = true;
    stopPlaybackBlocker();
    stopIdleBlocker();
    if (serverProcess && serverProcess.exitCode === null && !serverShuttingDown) {
      serverShuttingDown = true;
      event.preventDefault();
      shutdownLocalServerGracefully().finally(() => app.quit());
    }
  });
}
