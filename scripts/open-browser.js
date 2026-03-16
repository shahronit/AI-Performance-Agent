#!/usr/bin/env node
const { execSync } = require("child_process");
const url = "http://localhost:4000";

try {
  if (process.platform === "darwin") {
    execSync(`open "${url}"`, { stdio: "ignore" });
  } else if (process.platform === "win32") {
    execSync(`start "${url}"`, { stdio: "ignore", shell: true });
  } else {
    execSync(`xdg-open "${url}"`, { stdio: "ignore" });
  }
} catch (_) {
  console.log("Open %s in your browser", url);
}
