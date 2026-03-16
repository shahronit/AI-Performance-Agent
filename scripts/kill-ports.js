#!/usr/bin/env node
const { execSync } = require("child_process");
const ports = [4000, 5173];

function killPort(port) {
  try {
    if (process.platform === "win32") {
      execSync(`for /f "tokens=5" %a in ('netstat -aon ^| find ":${port}"') do taskkill /F /PID %a`, {
        stdio: "ignore",
        shell: true
      });
    } else {
      execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null || true`, {
        stdio: "ignore",
        shell: true
      });
    }
  } catch (_) {
    // Port may already be free
  }
}

ports.forEach(killPort);
