"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sakinaDesktop", {
  isElectron: true,
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke("sakina:toggle-fullscreen"),
  showWindow: () => ipcRenderer.invoke("sakina:show-window"),
  setPlaybackActive: (active) => ipcRenderer.send("sakina:playback-active", Boolean(active)),
  onResume: (cb) => {
    if (typeof cb !== "function") return () => {};
    const fn = () => cb();
    ipcRenderer.on("sakina:system-resume", fn);
    return () => ipcRenderer.removeListener("sakina:system-resume", fn);
  },
});

ipcRenderer.on("sakina:fullscreen-change", (_event, fullScreen) => {
  try {
    window.dispatchEvent(new CustomEvent("sakina-fullscreen-change", { detail: { fullScreen: Boolean(fullScreen) } }));
  } catch (_) {}
});
