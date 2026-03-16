## AI Performance Agent

This workspace contains an AI-powered agent that helps you design and generate human-like JMeter performance test plans for both frontend and backend services.

### Structure

- **backend**: Node.js + Express + TypeScript API; generates JMeter `.jmx` plans, runs tests, serves artifacts and (in dev) proxies the web app.
- **frontend**: React + Vite **web app** for configuring tests (Smoke, Load, Normal Load, Peak, Stress), discovering flows, and viewing results.
- **desktop**: **Performance Agent** (Electron) – opens the same web UI in a native window (requires the server to be running).
- **chrome-extension**: **Chrome extension** (Manifest v3) – discover flows and run tests from the browser toolbar; backend URL configurable.
- **cursor-skill**: Skill definition to integrate the agent into the Cursor IDE.

### Tech stack / LLM

- **Backend**: Node.js, Express, TypeScript.
- **Frontend**: React + Vite, TypeScript.
- **LLM**: Any HTTP-based LLM (e.g. OpenAI, Gemini) configurable via environment variables:
  - `LLM_BASE_URL`
  - `LLM_MODEL`
  - `LLM_API_KEY`
- **Performance tool**: Apache JMeter (CLI + `.jmx` test plans).

### Run with a single port (recommended)

From the **Performance** folder, one command runs backend + frontend on **one port (4000)**, frees ports if needed, then opens the **web app in your browser** and the **Performance Agent desktop app**:

```bash
cd Performance
npm run install:all
npm run install:desktop
npm run dev
```

- **Single port:** Open **http://localhost:4000** only (API and UI both served there).
- **Port cleanup:** The script frees port 4000 and 5173 before starting so previous runs don’t block.
- **All 3:** The same command starts the server, opens the web UI in your default browser, and launches the Performance Agent (Electron) window. The **Chrome extension** is loaded once in Chrome (see below); then it works whenever the server is running.

### Run backend and frontend separately

```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

Open the frontend at http://localhost:5173 and set `VITE_API_BASE=http://localhost:4000` in `frontend/.env` if needed.

---

### Web app

The **web app** is the React UI in `frontend/`. Use it by running the combined server and opening **http://localhost:4000** (see above). It provides:

- Base URL + journey description + test goal
- Discover flows (with journey-aware ordering)
- Confirm/select flows and run test
- Verdict, summary table, metrics, and **Open HTML dashboard** button

---

### Performance Agent (desktop app)

**Performance Agent** is the Electron desktop app that opens the web UI in a native window.

1. Install and run the server (so the web app is available at http://localhost:4000):
   ```bash
   npm run dev
   ```
2. Install and start Performance Agent:
   ```bash
   npm run install:desktop
   npm run desktop
   ```
   Or from the `desktop` folder: `npm install && npm run start`.

The desktop window loads http://localhost:4000. To point at a different URL, set `APP_URL` before starting (e.g. `APP_URL=http://localhost:4000 npm run desktop`).

#### Building installable packages (Mac & Windows)

From the repo root, install desktop deps and build for your current platform:

```bash
npm run install:desktop
npm run build:desktop
```

Output goes to **`desktop/dist/`**:
- **Mac:** `Performance Agent-1.0.0-mac.dmg` (and `.zip`). Open the DMG and drag the app to Applications.
- **Windows:** `Performance Agent-1.0.0-win.exe` (NSIS installer). Run the installer and choose install location.

Build for a specific platform from any machine (Windows build on Mac may need Wine):

```bash
npm run build:desktop:mac   # desktop/dist/*.dmg, *.zip
npm run build:desktop:win   # desktop/dist/*.exe
```

To build for Windows and **save the installer into the `windows` folder** in the project (for sharing or CI):

```bash
npm run build:desktop:win:save
```

Output: `windows/Performance Agent-1.0.0-win.exe` (and any related artifacts).

**Note:** The installed app still loads the web UI from a URL (default `http://localhost:4000`). Start the backend and frontend (e.g. `npm run dev`) so the app has something to load, or set `APP_URL` to your deployed server.

---

### Chrome extension

The **Chrome extension** lets you discover flows and run tests from the browser toolbar.

1. Ensure the backend is running (e.g. `npm run dev` from the project root so http://localhost:4000 is up).
2. Load the extension in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select the `chrome-extension` folder
3. Click the extension icon, set **Backend URL** (default http://localhost:4000), enter **Base URL** and **Journey**, then **Discover flows**. Select the flows you want and click **Run test**. When the run finishes, use **Open HTML dashboard** in the result to view the report.

