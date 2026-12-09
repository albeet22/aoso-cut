// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// Saving exports to a file the user picks, and sharing them afterwards:
// show in folder, open, send to a phone on the same Wi-Fi, open upload pages.
//
// The page can only touch files the user chose in a save dialog during this
// session, so it cannot read or serve anything else on the computer.
const { app, dialog, ipcMain, shell, BrowserWindow } = require("electron");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

/** Paths the user picked in a save dialog this session. */
const allowed = new Set();
/** Open file handles by id. */
const handles = new Map();
let phoneServer = null;
let phoneTimer = null;

const UPLOAD_PAGES = {
  youtube: "https://studio.youtube.com/",
  tiktok: "https://www.tiktok.com/upload",
  instagram: "https://www.instagram.com/",
  facebook: "https://www.facebook.com/",
  x: "https://x.com/compose/post",
  snapchat: "https://my.snapchat.com/",
};

function exportsFolder() {
  const dir = path.join(app.getPath("videos"), "AOSO CUT");
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {}
  return dir;
}

function safeName(name) {
  const cleaned = String(name || "video").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim();
  return cleaned.slice(0, 180) || "video";
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === "IPv4" && !item.internal) out.push(item.address);
    }
  }
  // Home networks first.
  return out.sort((a, b) => Number(!/^192\.168\./.test(a)) - Number(!/^192\.168\./.test(b)));
}

function stopPhoneServer() {
  if (phoneTimer) clearTimeout(phoneTimer);
  phoneTimer = null;
  if (phoneServer) {
    try {
      phoneServer.close();
    } catch {}
  }
  phoneServer = null;
}

function registerShare({ allowedOrigin }) {
  // Only the editor page itself may use these.
  const fromEditor = (event) => {
    const url = event.senderFrame?.url || event.sender.getURL();
    return typeof url === "string" && url.startsWith(allowedOrigin);
  };
  const handle = (channel, fn) =>
    ipcMain.handle(channel, (event, ...args) => (fromEditor(event) ? fn(event, ...args) : { ok: false, error: "Not allowed" }));

  handle("aoso:files:save-dialog", async (event, suggestedName, extension) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const ext = String(extension || "").replace(/[^a-z0-9]/gi, "").slice(0, 8);
    const result = await dialog.showSaveDialog(win, {
      defaultPath: path.join(exportsFolder(), safeName(suggestedName)),
      filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [],
    });
    if (result.canceled || !result.filePath) return { ok: false, cancelled: true };
    allowed.add(result.filePath);
    return { ok: true, path: result.filePath, name: path.basename(result.filePath) };
  });

  handle("aoso:files:open", async (_event, filePath) => {
    if (!allowed.has(filePath)) return { ok: false, error: "Not a file chosen for export" };
    try {
      const fd = await fs.promises.open(filePath, "w");
      const id = crypto.randomUUID();
      handles.set(id, { fd, filePath });
      return { ok: true, id };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  handle("aoso:files:write", async (_event, id, position, data) => {
    const handle = handles.get(id);
    if (!handle) return { ok: false, error: "File is not open" };
    try {
      const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      await handle.fd.write(bytes, 0, bytes.length, typeof position === "number" ? position : null);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  handle("aoso:files:close", async (_event, id, keep) => {
    const handle = handles.get(id);
    if (!handle) return { ok: true };
    handles.delete(id);
    try {
      await handle.fd.close();
      if (!keep) await fs.promises.unlink(handle.filePath).catch(() => {});
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  handle("aoso:files:reveal", (_event, filePath) => {
    if (!allowed.has(filePath)) return { ok: false };
    shell.showItemInFolder(filePath);
    return { ok: true };
  });

  handle("aoso:files:open-path", async (_event, filePath) => {
    if (!allowed.has(filePath)) return { ok: false };
    const error = await shell.openPath(filePath);
    return error ? { ok: false, error } : { ok: true };
  });

  handle("aoso:share:open-site", async (_event, site) => {
    const url = UPLOAD_PAGES[site];
    if (!url) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });

  // Send to phone: a one-file web server on the local network with a secret
  // link, stopped after 15 minutes or when the user closes the share window.
  handle("aoso:share:phone-start", async (_event, filePath) => {
    if (!allowed.has(filePath)) return { ok: false, error: "Not a file chosen for export" };
    stopPhoneServer();
    const addresses = lanAddresses();
    if (addresses.length === 0) return { ok: false, error: "This computer is not on a network" };
    const token = crypto.randomBytes(18).toString("base64url");
    const name = path.basename(filePath);
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || "/", "http://x");
      if (url.pathname !== `/${token}`) {
        res.statusCode = 404;
        res.end();
        return;
      }
      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch {
        res.statusCode = 404;
        res.end();
        return;
      }
      const type = /\.mp4$/i.test(name) ? "video/mp4" : /\.webm$/i.test(name) ? "video/webm" : /\.gif$/i.test(name) ? "image/gif" : "application/octet-stream";
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", type);
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
      if (range) {
        const start = range[1] ? Number(range[1]) : 0;
        const end = range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
        if (start > end || start >= stat.size) {
          res.statusCode = 416;
          res.end();
          return;
        }
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
        res.setHeader("Content-Length", String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.setHeader("Content-Length", String(stat.size));
      fs.createReadStream(filePath).pipe(res);
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "0.0.0.0", resolve);
    }).catch((error) => {
      throw error;
    });
    phoneServer = server;
    phoneTimer = setTimeout(stopPhoneServer, 15 * 60 * 1000);
    const port = server.address().port;
    const url = `http://${addresses[0]}:${port}/${token}`;
    let qr = null;
    try {
      qr = await require("qrcode").toDataURL(url, { margin: 1, width: 260, errorCorrectionLevel: "M" });
    } catch {}
    return { ok: true, url, qr, minutes: 15 };
  });

  handle("aoso:share:phone-stop", () => {
    stopPhoneServer();
    return { ok: true };
  });

  app.on("before-quit", stopPhoneServer);
}

module.exports = { registerShare };
