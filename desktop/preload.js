// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// The small, fixed set of desktop features the editor page may use.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("aosoDesktop", {
  updates: {
    status: () => ipcRenderer.invoke("aoso:update:status"),
    setToken: (token) => ipcRenderer.invoke("aoso:update:set-token", String(token || "")),
    check: () => ipcRenderer.invoke("aoso:update:check"),
    install: () => ipcRenderer.invoke("aoso:update:install"),
    restart: (options) =>
      ipcRenderer.invoke("aoso:update:restart", { url: String((options && options.url) || "") }),
    onProgress: (listener) => {
      const handler = (_event, value) => listener(Number(value) || 0);
      ipcRenderer.on("aoso:update:progress", handler);
      return () => ipcRenderer.removeListener("aoso:update:progress", handler);
    },
  },
  files: {
    saveDialog: (name, extension) => ipcRenderer.invoke("aoso:files:save-dialog", String(name || ""), String(extension || "")),
    open: (filePath) => ipcRenderer.invoke("aoso:files:open", String(filePath || "")),
    write: (id, position, data) => ipcRenderer.invoke("aoso:files:write", String(id || ""), Number(position) || 0, data),
    close: (id, keep) => ipcRenderer.invoke("aoso:files:close", String(id || ""), Boolean(keep)),
    reveal: (filePath) => ipcRenderer.invoke("aoso:files:reveal", String(filePath || "")),
    openPath: (filePath) => ipcRenderer.invoke("aoso:files:open-path", String(filePath || "")),
  },
  share: {
    openSite: (site) => ipcRenderer.invoke("aoso:share:open-site", String(site || "")),
    phoneStart: (filePath) => ipcRenderer.invoke("aoso:share:phone-start", String(filePath || "")),
    phoneStop: () => ipcRenderer.invoke("aoso:share:phone-stop"),
  },
  capture: {
    sources: () => ipcRenderer.invoke("aoso:capture:sources"),
    choose: (id, withAudio) => ipcRenderer.invoke("aoso:capture:choose", String(id || ""), Boolean(withAudio)),
    cursorStart: (displayId) => ipcRenderer.invoke("aoso:capture:cursor-start", String(displayId || "")),
    cursorStop: () => ipcRenderer.invoke("aoso:capture:cursor-stop"),
  },
});
