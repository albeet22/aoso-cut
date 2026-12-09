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
    onProgress: (listener) => {
      const handler = (_event, value) => listener(Number(value) || 0);
      ipcRenderer.on("aoso:update:progress", handler);
      return () => ipcRenderer.removeListener("aoso:update:progress", handler);
    },
  },
  capture: {
    sources: () => ipcRenderer.invoke("aoso:capture:sources"),
    choose: (id, withAudio) => ipcRenderer.invoke("aoso:capture:choose", String(id || ""), Boolean(withAudio)),
    cursorStart: (displayId) => ipcRenderer.invoke("aoso:capture:cursor-start", String(displayId || "")),
    cursorStop: () => ipcRenderer.invoke("aoso:capture:cursor-stop"),
  },
});
