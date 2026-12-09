// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// Screen recording support: lists screens and windows to record, hands the
// chosen one to the page's getDisplayMedia() call, and follows the mouse
// pointer while recording (for automatic zoom).
const { ipcMain, desktopCapturer, session, screen } = require("electron");

const SAMPLE_MS = 50;
const MAX_SAMPLES = 4 * 60 * 60 * (1000 / SAMPLE_MS); // four hours

let chosen = null;
let cursor = null;

function registerCapture({ allowedOrigin }) {
  const allowed = (event) => {
    const url = (event.senderFrame && event.senderFrame.url) || "";
    return url.startsWith(allowedOrigin);
  };
  const guard = (handler) => async (event, ...args) => {
    if (!allowed(event)) return { ok: false, error: "Not allowed" };
    try {
      return await handler(event, ...args);
    } catch (error) {
      return { ok: false, error: String((error && error.message) || error) };
    }
  };

  ipcMain.handle(
    "aoso:capture:sources",
    guard(async () => {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: false,
      });
      return {
        ok: true,
        sources: sources.map((source) => ({
          id: source.id,
          name: source.name,
          kind: source.id.startsWith("screen:") ? "screen" : "window",
          displayId: source.display_id || "",
          thumbnail: source.thumbnail.isEmpty() ? "" : source.thumbnail.toDataURL(),
        })),
      };
    }),
  );

  ipcMain.handle(
    "aoso:capture:choose",
    guard((_event, id, withAudio) => {
      chosen = { id: String(id || ""), audio: Boolean(withAudio) };
      return { ok: true };
    }),
  );

  // The page calls getDisplayMedia(); answer with the source picked above.
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"] });
      const source = (chosen && sources.find((s) => s.id === chosen.id)) || sources[0];
      if (!source) return callback({});
      const loopback = chosen && chosen.audio && process.platform === "win32";
      callback(loopback ? { video: source, audio: "loopback" } : { video: source });
    } catch {
      callback({});
    }
  });

  ipcMain.handle(
    "aoso:capture:cursor-start",
    guard((_event, displayId) => {
      stopCursor();
      const displays = screen.getAllDisplays();
      const display = displays.find((d) => String(d.id) === String(displayId)) || screen.getPrimaryDisplay();
      const bounds = display.bounds;
      const startedAt = Date.now();
      const samples = [];
      const timer = setInterval(() => {
        if (samples.length >= MAX_SAMPLES) return;
        const point = screen.getCursorScreenPoint();
        samples.push({
          t: (Date.now() - startedAt) / 1000,
          x: (point.x - bounds.x) / bounds.width,
          y: (point.y - bounds.y) / bounds.height,
        });
      }, SAMPLE_MS);
      cursor = { timer, samples };
      return { ok: true };
    }),
  );

  ipcMain.handle(
    "aoso:capture:cursor-stop",
    guard(() => {
      const samples = cursor ? cursor.samples : [];
      stopCursor();
      return { ok: true, samples };
    }),
  );
}

function stopCursor() {
  if (cursor) clearInterval(cursor.timer);
  cursor = null;
}

module.exports = { registerCapture };
