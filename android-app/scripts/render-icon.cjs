// يحوّل android-app/icon/icon.html إلى PNG بحجم 1024×1024 باستخدام Electron (المثبّت في المشروع الأب).
// الاستخدام: ..\node_modules\electron\dist\electron.exe scripts\render-icon.cjs
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const ICON_DIR = path.resolve(__dirname, "..", "icon");
const OUT = path.join(ICON_DIR, "sakina-icon-1024.png");

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024, height: 1024, show: false, frame: false, useContentSize: true,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: true },
  });
  win.webContents.setFrameRate(10);
  await win.loadFile(path.join(ICON_DIR, "icon.html"));
  await win.webContents.executeJavaScript("document.fonts.ready.then(() => document.fonts.check('200px SakinaThuluth'))")
    .then((ok) => console.log("thuluth font loaded:", ok));
  await new Promise((r) => setTimeout(r, 800));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  const size = img.getSize();
  fs.writeFileSync(OUT, img.toPNG());
  console.log("saved", OUT, size.width + "x" + size.height);
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
