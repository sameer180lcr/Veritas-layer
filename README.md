# Veritas Desktop + Installer Portal

This repo now supports:

- Electron desktop app that starts its own local backend automatically.
- Windows installer generation (`.exe`) for distribution.
- A Render-ready website (`installer-site/`) to host a download button for that installer.

## 1) Run Desktop App (No manual backend command)

```powershell
npm install
npm run electron:run
```

`electron:run` builds the frontend, launches Electron, and the app starts backend API internally.

## 2) Build Windows Installer

```powershell
npm run electron:installer
```

Generated installer is written to `dist/` (for example `Veritas Setup *.exe`).

## 3) Deploy Installer Website on Render

The Render blueprint is in [`render.yaml`](./render.yaml), and website source is in `installer-site/`.

### Deploy steps

1. Upload your generated installer (`.exe`) somewhere public (GitHub Release, S3, Cloudflare R2, etc.).
2. In Render, create Blueprint from this repo.
3. Set `WINDOWS_INSTALLER_URL` env var to your real installer URL.
4. (Optional) set `APP_VERSION` and `RELEASE_NOTES_URL`.
5. Deploy.

Users on other devices can open your Render URL and click **Download Windows Installer**.

### Download behavior

- Website button always points to `/download/windows`.
- If `WINDOWS_INSTALLER_URL` is set to a real URL, `/download/windows` redirects there.
- If `WINDOWS_INSTALLER_URL=local`, server tries local file from `INSTALLER_FILE_PATH`.
- If local file is missing, it redirects to your GitHub Releases page instead of failing.

Note: Most Git hosts reject binaries above 100 MB in normal git history. Your installer is much larger, so hosting the `.exe` on GitHub Releases/S3 and setting `WINDOWS_INSTALLER_URL` is the recommended path.

## 4) AI model requirement on target device

Installer includes the local backend, but AI features still need Ollama on that device:

```powershell
ollama pull gemma3:1b
ollama serve
```

You can change model via `.env`:

- `OLLAMA_MODEL=...`
- `OLLAMA_BASE_URL=...`
