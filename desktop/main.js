const { app, BrowserWindow, shell, ipcMain } = require("electron");
const path = require("path");

const APP_URL = process.env.APP_URL || "http://localhost:4000";

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
    title: "Performance Agent",
  });

  win.loadURL(APP_URL);
  win.on("closed", () => app.quit());
}

app.whenReady().then(() => {
  if (typeof ipcMain !== "undefined" && ipcMain.handle) {
    ipcMain.handle("open-external-url", (_event, url) => {
      if (typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://"))) {
        shell.openExternal(url);
      }
    });
  }
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
