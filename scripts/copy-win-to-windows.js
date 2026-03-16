#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const desktopDist = path.join(projectRoot, "desktop", "dist");
const windowsDir = path.join(projectRoot, "windows");

if (!fs.existsSync(desktopDist)) {
  console.warn("No desktop/dist folder found. Run build:desktop:win first.");
  process.exit(0);
}

if (!fs.existsSync(windowsDir)) {
  fs.mkdirSync(windowsDir, { recursive: true });
}

let copied = 0;
for (const name of fs.readdirSync(desktopDist)) {
  const lower = name.toLowerCase();
  if (
    lower.endsWith(".exe") ||
    (lower.endsWith(".blockmap") && name.includes("win"))
  ) {
    const src = path.join(desktopDist, name);
    const dest = path.join(windowsDir, name);
    fs.copyFileSync(src, dest);
    console.log("Copied:", name);
    copied++;
  }
}

if (copied === 0) {
  console.warn("No Windows artifacts found in desktop/dist.");
} else {
  console.log("Saved", copied, "file(s) to windows/");
}
