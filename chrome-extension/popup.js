const DEFAULT_API = "http://localhost:4000".replace(/\/$/, "");

const baseUrlEl = document.getElementById("baseUrl");
const journeyEl = document.getElementById("journey");
const testGoalEl = document.getElementById("testGoal");
const discoverBtn = document.getElementById("discoverBtn");
const startRecordingBtn = document.getElementById("startRecordingBtn");
const stopRecordingBtn = document.getElementById("stopRecordingBtn");
const recordingCountEl = document.getElementById("recordingCount");
const getFlowsGroup = document.getElementById("getFlowsGroup");
const recordingGroup = document.getElementById("recordingGroup");
const confirmFlowsDetails = document.getElementById("confirmFlowsDetails");
const flowsCountEl = document.getElementById("flowsCount");
const flowsList = document.getElementById("flowsList");
const runBtn = document.getElementById("runBtn");
const statusEl = document.getElementById("status");
const resetConfigBtn = document.getElementById("resetConfigBtn");

let candidateFlows = [];
let selectedFlowIndices = new Set();
let lastRunResult = null;

function getApiBase() {
  return DEFAULT_API;
}

function setStatus(msg, isError = false) {
  statusEl.textContent = msg || "";
  statusEl.className = "status" + (isError ? " error" : "");
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function saveStored() {
  chrome.storage.local.set({
    baseUrl: baseUrlEl.value,
    journey: journeyEl.value,
    testGoal: testGoalEl.value,
  });
}

async function loadStored() {
  try {
    const { baseUrl, journey, testGoal, recordingId } = await chrome.storage.local.get(["baseUrl", "journey", "testGoal", "recordingId"]);
    if (baseUrl) baseUrlEl.value = baseUrl;
    if (journey) journeyEl.value = journey;
    if (testGoal) testGoalEl.value = testGoal;
    if (recordingId) {
      try {
        const res = await fetch(`${getApiBase()}/api/recording/status?recordingId=${encodeURIComponent(recordingId)}`);
        const data = await res.json();
        if (data.recordingId) {
          getFlowsGroup.classList.add("hidden");
          recordingGroup.classList.remove("hidden");
          if (recordingCountEl) recordingCountEl.textContent = data.count ?? 0;
        } else {
          await chrome.storage.local.remove("recordingId");
        }
      } catch (_) {
        await chrome.storage.local.remove("recordingId");
      }
    }
  } catch (_) {}
}

function renderFlowsList() {
  if (candidateFlows.length === 0) {
    flowsList.innerHTML = '<p class="hint">No flows. Discover or record flows first.</p>';
    return;
  }
  flowsList.innerHTML = candidateFlows
    .map(
      (f, i) => `
    <label class="flow-item">
      <input type="checkbox" data-idx="${i}" ${selectedFlowIndices.has(i) ? "checked" : ""} />
      <span class="flow-step">Step ${i + 1}:</span>
      <span class="flow-url" title="${escapeHtml(f.url || "")}">${escapeHtml(f.url || "")}</span>
    </label>
  `
    )
    .join("");
  if (flowsCountEl) flowsCountEl.textContent = candidateFlows.length;
  confirmFlowsDetails.classList.remove("hidden");
  runBtn.disabled = false;
}

function showResult(data) {
  lastRunResult = data;
  chrome.storage.local.set({ lastRunResult: data }, () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("result.html") });
  });
  setStatus("Test finished. Result opened in new tab.");
}

function resetRequestArea() {
  candidateFlows = [];
  selectedFlowIndices = new Set();
  lastRunResult = null;
  getFlowsGroup.classList.remove("hidden");
  recordingGroup.classList.add("hidden");
  confirmFlowsDetails.classList.add("hidden");
  flowsList.innerHTML = "";
  runBtn.disabled = true;
  setStatus("");
  resetConfigBtn.classList.add("hidden");
  chrome.storage.local.remove(["recordingId", "lastRunResult"]);
  if (stopRecordingBtn && !stopRecordingBtn.classList.contains("hidden")) {
    recordingGroup.classList.add("hidden");
    getFlowsGroup.classList.remove("hidden");
  }
  chrome.tabs.create({ url: getApiBase() });
}


// —— Discover flows ——
discoverBtn.addEventListener("click", async () => {
  const baseUrl = baseUrlEl.value.trim();
  const journey = journeyEl.value.trim();
  if (!baseUrl || !journey) {
    setStatus("Enter base URL and journey.", true);
    return;
  }
  saveStored();
  discoverBtn.disabled = true;
  setStatus("Discovering flows...");
  try {
    const res = await fetch(`${getApiBase()}/api/auto-plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseUrl,
        journeyDescription: journey,
        testGoal: testGoalEl.value,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || res.statusText);
    }
    const data = await res.json();
    candidateFlows = Array.isArray(data.candidateFlows) ? data.candidateFlows : (data.flows || []);
    selectedFlowIndices = new Set(candidateFlows.map((_, i) => i));
    getFlowsGroup.classList.add("hidden");
    renderFlowsList();
    resetConfigBtn.classList.remove("hidden");
    setStatus(`Found ${candidateFlows.length} flow(s). Select and run.`);
  } catch (e) {
    setStatus(e.message === "Failed to fetch" ? "Server unreachable. Is it running at " + DEFAULT_API + "?" : e.message, true);
  } finally {
    discoverBtn.disabled = false;
  }
});

// —— Start recording ——
startRecordingBtn.addEventListener("click", async () => {
  saveStored();
  startRecordingBtn.disabled = true;
  const baseUrlToUse = baseUrlEl.value.trim() || undefined;
  try {
    const res = await fetch(`${getApiBase()}/api/recording/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl: baseUrlToUse }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to start recording");
    }
    const { recordingId } = await res.json();
    await chrome.storage.local.set({ recordingId });
    getFlowsGroup.classList.add("hidden");
    recordingGroup.classList.remove("hidden");
    if (recordingCountEl) recordingCountEl.textContent = "0";
    if (baseUrlToUse) chrome.tabs.create({ url: baseUrlToUse });
    setStatus(baseUrlToUse ? "Recording. Only URLs from the base URL site will be captured." : "Recording. Browse; URLs will be captured.");
  } catch (e) {
    setStatus(e.message === "Failed to fetch" ? "Server unreachable. Is it running?" : e.message, true);
  } finally {
    startRecordingBtn.disabled = false;
  }
});

// —— Stop recording ——
stopRecordingBtn.addEventListener("click", async () => {
  const { recordingId } = await chrome.storage.local.get("recordingId");
  if (!recordingId) {
    recordingGroup.classList.add("hidden");
    getFlowsGroup.classList.remove("hidden");
    return;
  }
  stopRecordingBtn.disabled = true;
  try {
    const res = await fetch(`${getApiBase()}/api/recording/stop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recordingId }),
    });
    await chrome.storage.local.remove("recordingId");
    recordingGroup.classList.add("hidden");
    getFlowsGroup.classList.add("hidden");
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || res.statusText);
    }
    const data = await res.json();
    candidateFlows = (data.flows || []).map((f) => ({ url: f.url || f, method: "GET", label: f.label }));
    selectedFlowIndices = new Set(candidateFlows.map((_, i) => i));
    renderFlowsList();
    resetConfigBtn.classList.remove("hidden");
    setStatus(`Recording stopped. ${(data.urls || []).length} URL(s) captured.`);
  } catch (e) {
    setStatus(e.message === "Failed to fetch" ? "Server unreachable." : e.message, true);
    getFlowsGroup.classList.remove("hidden");
  } finally {
    stopRecordingBtn.disabled = false;
  }
});

// —— Flows list checkbox ——
flowsList.addEventListener("change", (e) => {
  const input = e.target.tagName === "INPUT" ? e.target : e.target.querySelector("input[data-idx]");
  if (!input || input.type !== "checkbox") return;
  const idx = parseInt(input.dataset.idx, 10);
  if (Number.isNaN(idx)) return;
  if (input.checked) selectedFlowIndices.add(idx);
  else selectedFlowIndices.delete(idx);
});

// —— Run test ——
runBtn.addEventListener("click", async () => {
  const flowsToUse = candidateFlows.filter((_, i) => selectedFlowIndices.has(i));
  if (flowsToUse.length === 0) {
    setStatus("Select at least one flow.", true);
    return;
  }
  runBtn.disabled = true;
  setStatus("Running test (this may take a while)...");
  try {
    const res = await fetch(`${getApiBase()}/api/auto-plan-run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseUrl: baseUrlEl.value.trim(),
        testGoal: testGoalEl.value,
        flows: flowsToUse,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || res.statusText);
    }
    const data = await res.json();
    showResult(data);
    setStatus("Test finished.");
  } catch (e) {
    setStatus(e.message === "Failed to fetch" ? "Server unreachable." : e.message, true);
  } finally {
    runBtn.disabled = false;
  }
});

// —— Reset (request area) ——
resetConfigBtn.addEventListener("click", () => {
  resetRequestArea();
});

loadStored();

// Optional: poll recording count when recording
async function pollRecordingCount() {
  const { recordingId } = await chrome.storage.local.get("recordingId");
  if (!recordingId || !recordingCountEl) return;
  try {
    const res = await fetch(`${getApiBase()}/api/recording/status?recordingId=${encodeURIComponent(recordingId)}`);
    const data = await res.json();
    if (data.count !== undefined) recordingCountEl.textContent = data.count;
  } catch (_) {}
}
setInterval(pollRecordingCount, 2500);
