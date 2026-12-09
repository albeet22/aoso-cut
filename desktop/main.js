// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
const { app, BrowserWindow, dialog, shell, Menu, screen } = require("electron");
const { fork } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");
const { registerUpdater } = require("./updater");
const { registerCapture } = require("./capture");
const { registerShare } = require("./share");

// A fixed port keeps the page origin stable, so projects and imported media
// stored in the app's browser storage survive between launches.
const PORT = 38417;
const HOST = "127.0.0.1";
const URL_ROOT = `http://${HOST}:${PORT}`;
const APP_NAME = "AOSO CUT";

// Projects and media live in this folder; it keeps its original name so the
// rename to AOSO CUT never hides existing work.
app.setPath("userData", path.join(app.getPath("appData"), "opencut-desktop"));
app.setName(APP_NAME);

// GPU video decode/encode and rasterisation for faster preview and export.
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-zero-copy");
// Hardware decoding of phone (HEVC / H.265) videos, and no slowdown when the
// window is in the background.
app.commandLine.appendSwitch("enable-features", "PlatformHEVCDecoderSupport");
app.commandLine.appendSwitch("disable-renderer-backgrounding");

let serverProcess = null;
let mainWindow = null;

function serverDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "server")
    : path.join(__dirname, "server");
}

function startServer() {
  const dir = serverDir();
  const entry = path.join(dir, "apps", "web", "server.js");
  serverProcess = fork(entry, [], {
    cwd: path.join(dir, "apps", "web"),
    stdio: "ignore",
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(PORT),
      HOSTNAME: HOST,
      NEXT_TELEMETRY_DISABLED: "1",
      // Values required by the app's env schema. Nothing here is a real
      // service: the editor runs fully offline on this machine.
      NEXT_PUBLIC_SITE_URL: URL_ROOT,
      NEXT_PUBLIC_MARBLE_API_URL: "https://api.marblecms.com",
      DATABASE_URL: "postgresql://opencut:opencut@localhost:5432/opencut",
      BETTER_AUTH_SECRET: "opencut-desktop-local-secret-0123456789abcdef",
      UPSTASH_REDIS_REST_URL: "http://localhost:8079",
      UPSTASH_REDIS_REST_TOKEN: "local",
      MARBLE_WORKSPACE_KEY: "local",
      FREESOUND_CLIENT_ID: "local",
      FREESOUND_API_KEY: "local",
    },
  });
  serverProcess.on("exit", () => {
    serverProcess = null;
  });
}

function waitForServer({ timeoutMs }) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${URL_ROOT}/api/health`, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error(`The ${APP_NAME} engine did not start in time.`));
        return;
      }
      setTimeout(attempt, 400);
    };
    attempt();
  });
}

// Where the window was and which page was open, so the app comes back the
// same way: the window always, the page only right after an update.
function windowStateFile() {
  return path.join(app.getPath("userData"), "window-state.json");
}
function resumeFile() {
  return path.join(app.getPath("userData"), "resume-after-update.json");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  try {
    fs.writeFileSync(file, JSON.stringify(value));
  } catch {
    // Not important enough to stop anything.
  }
}

function savedBounds() {
  const state = readJson(windowStateFile());
  if (!state || !state.bounds) return null;
  const { x, y, width, height } = state.bounds;
  if (![x, y, width, height].every(Number.isFinite) || width < 400 || height < 300) return null;
  // Only if the spot is still on a connected screen.
  const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
  const overlapX = Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
  const overlapY = Math.min(y + height, area.y + area.height) - Math.max(y, area.y);
  if (overlapX < 100 || overlapY < 100) return null;
  return { bounds: { x, y, width, height }, maximized: Boolean(state.maximized), fullScreen: Boolean(state.fullScreen) };
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  writeJson(windowStateFile(), {
    bounds: mainWindow.getNormalBounds(),
    maximized: mainWindow.isMaximized(),
    fullScreen: mainWindow.isFullScreen(),
  });
}

/** The page to open after an update, once, if the update was recent. */
function takeResumeUrl() {
  const resume = readJson(resumeFile());
  try {
    fs.rmSync(resumeFile(), { force: true });
  } catch {
    // Ignore.
  }
  if (!resume || typeof resume.url !== "string") return null;
  if (!(Date.now() - Number(resume.at) < 30 * 60 * 1000)) return null;
  if (!resume.url.startsWith(`${URL_ROOT}/`)) return null;
  return resume.url;
}

function createWindow() {
  const saved = savedBounds();
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 900,
    ...(saved ? saved.bounds : {}),
    minWidth: 1000,
    minHeight: 640,
    show: false,
    backgroundColor: "#0a0a0a",
    title: APP_NAME,
    icon: path.join(__dirname, "build", "icon.ico"),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      // Keep exporting at full speed when the window is minimised or behind others.
      backgroundThrottling: false,
    },
  });
  if (!saved || saved.maximized) mainWindow.maximize();
  if (saved && saved.fullScreen) mainWindow.setFullScreen(true);
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.loadURL(takeResumeUrl() || `${URL_ROOT}/projects`);
  mainWindow.on("close", saveWindowState);

  // The very first load after an install can come up blank while the engine
  // warms up. If the page has no content a few seconds after loading, or the
  // load failed, reload it (at most three times).
  let reloads = 0;
  const reloadIfBlank = () => {
    if (!mainWindow || reloads >= 3) return;
    mainWindow.webContents
      .executeJavaScript("document.body ? document.body.innerText.trim().length : 0")
      .then((length) => {
        if (length === 0 && mainWindow) {
          reloads++;
          mainWindow.reload();
        }
      })
      .catch(() => {});
  };
  // On Windows the first page after start sometimes paints blank even though
  // it has content; one quick reload (what Ctrl+R does) always fixes it.
  let firstLoad = true;
  mainWindow.webContents.on("did-finish-load", () => {
    if (firstLoad) {
      firstLoad = false;
      setTimeout(() => mainWindow && mainWindow.reload(), 800);
      return;
    }
    setTimeout(reloadIfBlank, 4000);
  });
  mainWindow.webContents.on("did-fail-load", () => {
    if (reloads < 3 && mainWindow) {
      reloads++;
      setTimeout(() => mainWindow && mainWindow.reload(), 1000);
    }
  });

  // Links to other sites open in the normal system browser, not inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(URL_ROOT)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    registerUpdater({
      allowedOrigin: URL_ROOT,
      childPids: () => (serverProcess && serverProcess.pid ? [serverProcess.pid] : []),
      // The page has already saved the project. Remember the window and the
      // open page, then close without the "unsaved changes" check.
      beforeExit: ({ url }) => {
        saveWindowState();
        if (url && url.startsWith(`${URL_ROOT}/`)) writeJson(resumeFile(), { url, at: Date.now() });
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
        stopServer();
      },
    });
    registerCapture({ allowedOrigin: URL_ROOT });
    registerShare({ allowedOrigin: URL_ROOT });
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      copyright: "Copyright (C) 2026 AWS ALRAMMAHI. Licensed under LGPL-3.0-or-later.",
    });
    try {
      startServer();
      await waitForServer({ timeoutMs: 60000 });
      createWindow();
    } catch (error) {
      dialog.showErrorBox(APP_NAME, String(error && error.message ? error.message : error));
      stopServer();
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    stopServer();
    app.quit();
  });
  app.on("before-quit", stopServer);
}
