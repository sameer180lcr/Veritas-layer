const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, nativeImage } = require("electron");
const { spawn } = require("child_process");
const http = require("http");

let backendProcess = null;

function resolveAppPath(...segments) {
  return path.join(__dirname, "..", ...segments);
}

function startBackendIfNeeded() {
  const backendPort = process.env.PORT || "3001";
  const backendHealthUrl = `http://localhost:${backendPort}/api/health`;
  if (process.env.ELECTRON_RUN_EXTERNAL_SERVER === "1") {
    return waitForBackend(backendHealthUrl);
  }

  const serverEntry = resolveAppPath("server.js");
  const childEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    PORT: process.env.PORT || "3001",
  };

  const backendRuntime = app.isPackaged ? process.execPath : "node";
  backendProcess = spawn(backendRuntime, [serverEntry], {
    cwd: resolveAppPath(),
    env: childEnv,
    stdio: "inherit",
  });

  backendProcess.on("error", (error) => {
    console.error("Failed to start backend process:", error);
  });

  backendProcess.on("exit", () => {
    backendProcess = null;
  });

  return waitForBackend(backendHealthUrl);
}

function waitForBackend(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve) => {
    const probe = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve(true);
          return;
        }
        retry();
      });

      req.on("error", retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() >= deadline) {
        resolve(false);
        return;
      }
      setTimeout(probe, 300);
    };

    probe();
  });
}

function createWindow() {
  const preloadPath = resolveAppPath("electron", "preload.cjs");
  const iconCandidates = [
    resolveAppPath("public", "logo.png"),
    resolveAppPath("public", "icon.png"),
    resolveAppPath("public", "favicon.ico"),
  ];
  const windowIcon = iconCandidates.find((candidate) => {
    if (!fs.existsSync(candidate)) return false;
    const image = nativeImage.createFromPath(candidate);
    return !image.isEmpty();
  });

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 700,
    icon: windowIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
    return;
  }

  mainWindow.loadFile(resolveAppPath("dist", "index.html"));
}

app.whenReady().then(async () => {
  app.setAppUserModelId("com.veritas.desktop");
  await startBackendIfNeeded();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
  }
});
