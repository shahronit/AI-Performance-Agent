const DEFAULT_API = "http://localhost:4000";
const POLL_INTERVAL_MS = 2500;

let activeRecordingId = null;
let lastCapturedRecordingId = null; // so we only "capture all tabs" once per session
let pollTimer = null;

function isValidHttpUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

async function getApiBase() {
  const o = await chrome.storage.local.get("apiBase");
  return (o.apiBase || DEFAULT_API).replace(/\/$/, "");
}

async function fetchActiveRecording() {
  try {
    const base = await getApiBase();
    const res = await fetch(`${base}/api/recording/active`);
    const data = await res.json();
    activeRecordingId = data.recordingId || null;
  } catch (_) {
    activeRecordingId = null;
  }
}

async function sendUrl(url, title) {
  if (!activeRecordingId || !isValidHttpUrl(url)) return;
  try {
    const base = await getApiBase();
    await fetch(`${base}/api/recording/url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recordingId: activeRecordingId, url, title: title || "" }),
    });
  } catch (_) {}
}

async function captureAllOpenTabs() {
  if (!activeRecordingId) return;
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.url && isValidHttpUrl(tab.url)) {
        await sendUrl(tab.url, tab.title);
      }
    }
  } catch (_) {}
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    await fetchActiveRecording();
    if (activeRecordingId && lastCapturedRecordingId !== activeRecordingId) {
      lastCapturedRecordingId = activeRecordingId;
      await captureAllOpenTabs();
    }
    if (!activeRecordingId) lastCapturedRecordingId = null;
  }, POLL_INTERVAL_MS);
  fetchActiveRecording().then(() => {
    if (activeRecordingId && lastCapturedRecordingId !== activeRecordingId) {
      lastCapturedRecordingId = activeRecordingId;
      captureAllOpenTabs();
    }
  });
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  activeRecordingId = null;
  lastCapturedRecordingId = null;
}

// When any tab finishes loading, ensure we have active session and send this tab's URL
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;
  await fetchActiveRecording();
  if (activeRecordingId && isValidHttpUrl(tab.url)) {
    await sendUrl(tab.url, tab.title);
  }
});

// Keep checking for active recording so we capture all open tabs (including ones that don't navigate)
chrome.runtime.onStartup.addListener(() => {
  startPolling();
});

chrome.runtime.onInstalled.addListener(() => {
  startPolling();
});

// Start polling when background script loads (e.g. browser start or extension load)
startPolling();

// Content script sends clicked link URLs so we record them immediately
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "RECORD_URL" && msg.url) {
    (async () => {
      await fetchActiveRecording();
      await sendUrl(msg.url, msg.title);
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
  }
  return true; // keep channel open for async sendResponse
});
