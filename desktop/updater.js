// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// In-app updates from the private GitHub repository's releases.
//
// The repository is private, so reading its releases needs a GitHub token
// with read-only access to it. The token is typed once in the app, encrypted
// with the operating system's key store (safeStorage) and kept in the app's
// data folder. The page can save or clear it but never read it back.
const { app, ipcMain, safeStorage, net } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const REPO = "albeet22/aoso-cut";
const API = "https://api.github.com";

function tokenFile() {
  return path.join(app.getPath("userData"), "update-token.bin");
}

function readToken() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const data = fs.readFileSync(tokenFile());
    return safeStorage.decryptString(data);
  } catch {
    return null;
  }
}

function saveToken(token) {
  const value = String(token || "").trim();
  if (!value) {
    fs.rmSync(tokenFile(), { force: true });
    return { ok: true };
  }
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(value)) {
    return { ok: false, error: "This doesn't look like a GitHub token" };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return { ok: false, error: "Secure storage is not available on this computer" };
  }
  fs.writeFileSync(tokenFile(), safeStorage.encryptString(value));
  return { ok: true };
}

/** -1, 0 or 1, comparing dotted numeric versions ("1.2.0" vs "1.10.0"). */
function compareVersions(a, b) {
  const pa = String(a).replace(/^v/, "").split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function request(url, { token, accept, onData } = {}) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: "manual" });
    req.setHeader("User-Agent", "AOSO-CUT-Updater");
    req.setHeader("Accept", accept || "application/vnd.github+json");
    req.setHeader("X-GitHub-Api-Version", "2022-11-28");
    if (token) req.setHeader("Authorization", `Bearer ${token}`);
    req.on("redirect", (_status, _method, redirectUrl) => {
      req.abort();
      // The download host gets no GitHub token.
      request(redirectUrl, { accept, onData }).then(resolve, reject);
    });
    req.on("response", (res) => {
      const chunks = [];
      res.on("data", (chunk) => {
        if (onData) onData(chunk, res);
        else chunks.push(chunk);
      });
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

async function latestRelease() {
  // A public repository needs no token; a saved token is used if there is one.
  const token = readToken();
  const res = await request(`${API}/repos/${REPO}/releases/latest`, { token });
  if (res.status === 401) return { ok: false, error: "The token was refused. Create a new one." };
  if (res.status === 404) {
    return token
      ? { ok: false, error: "No release found, or the token can't read this repository." }
      : { ok: false, error: "needs-token" };
  }
  if (res.status !== 200) return { ok: false, error: `GitHub answered ${res.status}` };
  const release = JSON.parse(res.body.toString("utf8"));
  const latest = String(release.tag_name || "").replace(/^v/, "");
  const asset = (release.assets || []).find((a) => /\.exe$/i.test(a.name));
  return {
    ok: true,
    current: app.getVersion(),
    latest,
    available: Boolean(asset) && compareVersions(latest, app.getVersion()) > 0,
    notes: String(release.body || "").slice(0, 2000),
    asset: asset ? { id: asset.id, name: asset.name, size: asset.size } : null,
  };
}

let installing = false;
/** The downloaded installer, waiting for the page to save and restart. */
let ready = null;

// Runs after the app has fully closed: waits for every AOSO CUT process to
// end, installs silently into the same folder, and opens the app again. If
// the installer fails or the app does not come back, it starts the app that
// is there, so the app never just disappears.
const HELPER = String.raw`param([string]$Installer, [string]$InstallDir, [string]$AppExe, [string]$WaitPids, [string]$LogFile)
$ErrorActionPreference = 'SilentlyContinue'
function Log($m) { Add-Content -LiteralPath $LogFile -Value ((Get-Date).ToString('s') + ' ' + $m) }
function AppProcesses { Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($InstallDir, [System.StringComparison]::OrdinalIgnoreCase) } }
Log "update helper started"
foreach ($p in ($WaitPids -split ',')) { if ($p) { Wait-Process -Id ([int]$p) -Timeout 60 } }
$deadline = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $deadline -and (AppProcesses)) { Start-Sleep -Milliseconds 500 }
AppProcesses | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep -Milliseconds 500
$code = -1
try {
  $proc = Start-Process -FilePath $Installer -ArgumentList ('/S --updated --force-run /D=' + $InstallDir) -PassThru
  $proc.WaitForExit()
  $code = $proc.ExitCode
} catch { Log ("installer did not start: " + $_) }
Log ("installer finished: " + $code)
for ($i = 0; $i -lt 20; $i++) { if (AppProcesses) { break }; Start-Sleep -Milliseconds 500 }
if (-not (AppProcesses) -and (Test-Path -LiteralPath $AppExe)) { Start-Process -FilePath $AppExe; Log "app started by the helper" }
Remove-Item -LiteralPath $Installer -Force
`;

async function download(sender) {
  if (installing) return { ok: false, error: "An update is already being installed" };
  if (process.platform !== "win32" || !app.isPackaged) {
    return { ok: false, error: "Updates install only in the Windows app" };
  }
  const info = await latestRelease();
  if (!info.ok) return info;
  if (!info.available || !info.asset) return { ok: false, error: "You already have the latest version" };
  if (ready && ready.version === info.latest && fs.existsSync(ready.target)) {
    return { ok: true, version: info.latest, ready: true };
  }
  installing = true;
  const token = readToken();
  const target = path.join(os.tmpdir(), `AOSO-CUT-Setup-${info.latest}.exe`);
  const out = fs.createWriteStream(target);
  let received = 0;
  let lastSent = 0;
  try {
    const res = await request(`${API}/repos/${REPO}/releases/assets/${info.asset.id}`, {
      token,
      accept: "application/octet-stream",
      onData: (chunk) => {
        out.write(chunk);
        received += chunk.length;
        const now = Date.now();
        if (now - lastSent > 300 && !sender.isDestroyed()) {
          lastSent = now;
          sender.send("aoso:update:progress", received / info.asset.size);
        }
      },
    });
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    if (res.status !== 200) throw new Error(`Download failed (${res.status})`);
    if (fs.statSync(target).size !== info.asset.size) throw new Error("The download is incomplete");
  } catch (error) {
    out.destroy();
    fs.rmSync(target, { force: true });
    return { ok: false, error: String((error && error.message) || error) };
  } finally {
    installing = false;
  }
  if (!sender.isDestroyed()) sender.send("aoso:update:progress", 1);
  ready = { target, version: info.latest };
  return { ok: true, version: info.latest, ready: true };
}

/**
 * Starts the helper that installs the downloaded version once this app has
 * closed. Resolves false if the helper could not be started.
 */
function startHelper({ pids }) {
  const installDir = path.dirname(process.execPath);
  const stamp = Date.now();
  const script = path.join(os.tmpdir(), `aoso-cut-update-${stamp}.ps1`);
  const log = path.join(app.getPath("userData"), "update.log");
  fs.writeFileSync(script, "\ufeff" + HELPER, "utf8");
  const shellPath = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(
        shellPath,
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-WindowStyle",
          "Hidden",
          "-File",
          script,
          "-Installer",
          ready.target,
          "-InstallDir",
          installDir,
          "-AppExe",
          process.execPath,
          "-WaitPids",
          pids.join(","),
          "-LogFile",
          log,
        ],
        { detached: true, stdio: "ignore", windowsHide: true },
      );
    } catch {
      resolve(false);
      return;
    }
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}

async function restartIntoUpdate(hooks) {
  if (!ready || !fs.existsSync(ready.target)) {
    return { ok: false, error: "Download the update first" };
  }
  const pids = [process.pid, ...(hooks.childPids ? hooks.childPids() : [])];
  const started = await startHelper({ pids });
  if (!started) {
    // No PowerShell: let the installer close the app itself.
    spawn(ready.target, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore" }).unref();
  }
  hooks.beforeExit();
  setTimeout(() => app.exit(0), 150);
  return { ok: true, version: ready.version };
}

function registerUpdater({ allowedOrigin, childPids, beforeExit }) {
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
  ipcMain.handle("aoso:update:status", guard(() => ({ ok: true, version: app.getVersion(), hasToken: Boolean(readToken()) })));
  ipcMain.handle("aoso:update:set-token", guard((_e, token) => saveToken(token)));
  ipcMain.handle("aoso:update:check", guard(() => latestRelease()));
  ipcMain.handle("aoso:update:install", guard((event) => download(event.sender)));
  ipcMain.handle(
    "aoso:update:restart",
    guard((event, options) =>
      restartIntoUpdate({
        childPids,
        beforeExit: () => beforeExit({ url: options && typeof options.url === "string" ? options.url : null }),
      }),
    ),
  );
}

module.exports = { registerUpdater, compareVersions };
