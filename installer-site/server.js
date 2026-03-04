import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const port = Number(process.env.PORT) || 10000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const appName = process.env.APP_NAME || "Veritas";
const version = process.env.APP_VERSION || "Latest";
const windowsInstallerUrl =
  process.env.WINDOWS_INSTALLER_URL || "local";
const releaseNotesUrl = process.env.RELEASE_NOTES_URL || "#";
const githubRepo = process.env.GITHUB_REPO || "sameer180lcr/Veritas-layer";
const releasesPageUrl = `https://github.com/${githubRepo}/releases`;
const installerFilePath =
  process.env.INSTALLER_FILE_PATH ||
  path.resolve(__dirname, "..", "dist", "Veritas Setup 0.0.0.exe");

app.use(express.static("public"));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", app: "installer-site" });
});

app.get("/download/windows", (_req, res) => {
  if (windowsInstallerUrl && windowsInstallerUrl !== "local") {
    res.redirect(windowsInstallerUrl);
    return;
  }

  if (!fs.existsSync(installerFilePath)) {
    res.redirect(releasesPageUrl);
    return;
  }

  res.download(installerFilePath);
});

app.get("/", (_req, res) => {
  const safeAppName = appName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeVersion = version.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const effectiveReleaseNotesUrl =
    releaseNotesUrl && releaseNotesUrl !== "#" ? releaseNotesUrl : releasesPageUrl;
  const safeReleaseNotes = effectiveReleaseNotesUrl.replace(/"/g, "%22");

  res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeAppName} Installer</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <main class="wrap">
      <div class="card">
        <img src="/icon.png" alt="${safeAppName} icon" class="icon" onerror="this.style.display='none'" />
        <h1>${safeAppName} Desktop Installer</h1>
        <p class="meta">Version: ${safeVersion}</p>
        <p class="desc">
          Download and install ${safeAppName} on another Windows device. The desktop app includes its local API backend.
        </p>
        <div class="actions">
          <a class="btn primary" href="/download/windows">Download Windows Installer</a>
          <a class="btn" href="${safeReleaseNotes}">Release Notes</a>
        </div>
        <ul class="tips">
          <li>After install, launch from Start Menu.</li>
          <li>For AI features, install and run Ollama on that device.</li>
          <li>Default model: <code>gemma3:1b</code>.</li>
        </ul>
      </div>
    </main>
  </body>
</html>`);
});

app.listen(port, () => {
  console.log(`Installer site running on port ${port}`);
});
