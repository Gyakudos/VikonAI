"use strict";

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
} = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const APP_ID = "studio.vikon.app";
const START_TIMEOUT_MS = 45000;
const DEFAULT_REMOTE_PORT = 43110;

let serverProcess = null;
let mainWindow = null;
let serverUrl = null;
let quitting = false;
let recentServerLog = [];

function parseFlag(value) {
  if (!value) return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return undefined;
}

function validPort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : undefined;
}

/** Mirrors `readRemoteSetting()` in src/lib/settings.ts. */
function readRemoteConfig(dotenv) {
  const envRemote =
    parseFlag(process.env.VIKON_REMOTE) ??
    parseFlag(process.env.VIKON_LAN) ??
    parseFlag(dotenv.VIKON_REMOTE) ??
    parseFlag(dotenv.VIKON_LAN);
  const envPort =
    validPort(process.env.VIKON_PORT) ?? validPort(dotenv.VIKON_PORT);

  let stored = {};
  try {
    const file = path.join(app.getPath("userData"), "config.json");
    stored = JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch {
    stored = {};
  }

  const remote = stored.remote && typeof stored.remote === "object" ? stored.remote : {};
  return {
    enabled: envRemote ?? remote.enabled === true,
    port: envPort ?? validPort(remote.port) ?? DEFAULT_REMOTE_PORT,
    envOverride: envRemote !== undefined || envPort !== undefined,
  };
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => {
      probe.close(() => resolve(true));
    });
    probe.listen(port, "0.0.0.0");
  });
}

app.setAppUserModelId(APP_ID);

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(boot).catch(handleFatal);

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => {
    quitting = true;
    stopServer();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      if (serverUrl) void showApp(serverUrl);
    }
  });
}

async function boot() {
  Menu.setApplicationMenu(null);

  // Overlap local-server startup with window creation: the splash screen is
  // visible within a few hundred milliseconds while Next boots behind it.
  const serverStart = startServer();
  createWindow();

  const url = await serverStart;
  serverUrl = url;
  await showApp(url);
}

function showApp(url) {
  if (!mainWindow || mainWindow.isDestroyed()) return Promise.resolve();
  return mainWindow.loadURL(url).catch(handleFatal);
}

function appRoot() {
  return app.getAppPath();
}

function standaloneDir() {
  return path.join(appRoot(), ".next", "standalone");
}

function executableDir() {
  // electron-builder's portable target unpacks to a temp folder and exposes the
  // folder containing the .exe through this variable.
  return process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath("exe"));
}

function readEnvFiles() {
  const dirs = [executableDir(), process.cwd()];
  const seen = new Set();
  const values = {};

  for (const dir of dirs) {
    if (seen.has(dir)) continue;
    seen.add(dir);

    for (const name of [".env.local", ".env"]) {
      const file = path.join(dir, name);
      let text;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch {
        continue;
      }

      for (const line of text.split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (!match) continue;
        const [, key, raw] = match;
        if (values[key] !== undefined) continue;
        let value = raw.trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        values[key] = value;
      }
    }
  }

  return values;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => {
        if (!port) reject(new Error("Could not reserve a local port."));
        else resolve(port);
      });
    });
  });
}

function waitForServer(url, timeoutMs) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const attempt = () => {
      const request = http.get(`${url}/api/config`, (response) => {
        response.resume();
        if (response.statusCode && response.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });

      request.on("error", retry);
      request.setTimeout(1000, () => {
        request.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error("The local server did not start in time."));
        return;
      }
      setTimeout(attempt, 100);
    };

    attempt();
  });
}

async function startServer() {
  const cwd = standaloneDir();
  const serverEntry = path.join(cwd, "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      "Missing .next/standalone/server.js. Build the desktop bundle first (npm run desktop:build).",
    );
  }

  const dotenv = readEnvFiles();
  const remote = readRemoteConfig(dotenv);

  let port;
  if (remote.enabled) {
    port = remote.port;
    if (!(await portIsFree(port))) {
      throw new Error(
        `Remote access is on and port ${port} is already in use. Close the other app or set VIKON_PORT to a free port.`,
      );
    }
  } else {
    port = await findFreePort();
  }

  const env = {
    ...process.env,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    PORT: String(port),
    HOSTNAME: remote.enabled ? "0.0.0.0" : "127.0.0.1",
    // Tells /api/remote that the listener already covers the network without
    // marking the stored setting as environment-locked.
    VIKON_REMOTE_ACTIVE: remote.enabled ? "1" : "0",
    VIKON_CONFIG_DIR: app.getPath("userData"),
    ELECTRON_RUN_AS_NODE: "1",
  };

  // Env files next to the executable override the settings saved in-app,
  // matching the documented precedence.
  for (const [key, value] of Object.entries(dotenv)) {
    if (env[key] === undefined && (key.startsWith("LUMA_") || key.startsWith("VIKON_"))) {
      env[key] = value;
    }
  }

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const capture = (chunk) => {
    const text = String(chunk).trimEnd();
    if (!text) return;
    recentServerLog.push(text);
    if (recentServerLog.length > 40) recentServerLog.shift();
    console.log(`[server] ${text}`);
  };

  serverProcess.stdout.on("data", capture);
  serverProcess.stderr.on("data", capture);

  serverProcess.on("error", (error) => {
    console.error("[server] failed to spawn", error);
  });

  serverProcess.on("exit", (code, signal) => {
    serverProcess = null;
    if (quitting) return;

    console.error(`[server] exited (code=${code}, signal=${signal})`);
    const detail = recentServerLog.slice(-12).join("\n");
    dialog.showMessageBox({
      type: "error",
      title: "Vikon Studio stopped",
      message: "The local Vikon server stopped unexpectedly.",
      detail: detail || "No server output was captured.",
      buttons: ["Quit"],
      defaultId: 0,
      noLink: true,
    }).finally(() => app.quit());
  });

  const url = `http://127.0.0.1:${port}`;

  try {
    await waitForServer(url, START_TIMEOUT_MS);
  } catch (error) {
    stopServer();
    throw error;
  }

  console.log(`[vikon] server ready at ${url}`);
  if (remote.enabled) {
    console.log(`[vikon] remote access enabled on port ${port} (LAN + Tailscale)`);
    void logRemoteUrls(url);
  }
  return url;
}

function logRemoteUrls(base) {
  const request = http.get(`${base}/api/remote`, (response) => {
    let body = "";
    response.setEncoding("utf8");
    response.on("data", (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) request.destroy();
    });
    response.on("end", () => {
      try {
        const data = JSON.parse(body);
        for (const entry of data.urls ?? []) {
          console.log(`[vikon] ${entry.label}: ${entry.url}`);
        }
      } catch {
        // Logging is best-effort; the dialog still shows the addresses.
      }
    });
  });
  request.setTimeout(5000, () => request.destroy());
  request.on("error", () => {});
}

function stopServer() {
  if (!serverProcess) return;
  try {
    serverProcess.kill();
  } catch (error) {
    console.error("[server] could not stop cleanly", error);
  }
  serverProcess = null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: "#050508",
    title: "Vikon Studio",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, "splash.html")).catch(() => {
    // A missing splash should never block the real app from loading.
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (isHttpUrl(target)) void shell.openExternal(target);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, target) => {
    if (serverUrl && target.startsWith(serverUrl)) return;
    event.preventDefault();
    if (isHttpUrl(target)) void shell.openExternal(target);
  });

  mainWindow.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  if (!app.isPackaged) {
    mainWindow.webContents.on("before-input-event", (event, input) => {
      const toggleDevTools =
        input.key === "F12" ||
        (input.control && input.shift && input.key.toLowerCase() === "i");
      if (toggleDevTools) {
        mainWindow.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function handleFatal(error) {
  console.error("[vikon] fatal", error);
  dialog.showErrorBox(
    "Vikon Studio could not start",
    `${error instanceof Error ? error.message : String(error)}\n\n${
      recentServerLog.slice(-10).join("\n") || ""
    }`.trim(),
  );
  quitting = true;
  stopServer();
  app.quit();
}
