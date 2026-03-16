(function () {
  const DEFAULT_APP_URL = "http://localhost:4000";

  function escapeHtml(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function render(data) {
    const content = document.getElementById("content");
    if (!data) {
      content.innerHTML = '<p class="no-result">No result data. Run a test from the extension popup.</p>';
      return;
    }
    const verdict = (data.verdict || "UNKNOWN").toUpperCase();
    const flowsHtml =
      data.flows && data.flows.length > 0
        ? `
      <details class="result-details">
        <summary>Discovered flows / endpoints (${data.flows.length})</summary>
        <ul class="flows-list-results">
          ${data.flows
            .map(
              (f, i) =>
                `<li class="flow-row"><span class="flow-step">Step ${i + 1}:</span><span class="flow-url">${escapeHtml(f.url || "")}</span></li>`
            )
            .join("")}
        </ul>
      </details>
    `
        : "";
    const paramsHtml =
      data.resolvedParams
        ? `
      <p class="result-params">
        Threads: ${data.resolvedParams.threads} · Ramp-up: ${data.resolvedParams.rampUpSeconds}s
        ${data.resolvedParams.durationSeconds ? ` · Duration: ${data.resolvedParams.durationSeconds}s` : ""}
      </p>
    `
        : "";
    content.innerHTML = `
      <div class="verdict ${verdict === "PASS" ? "pass" : "fail"}">Verdict: ${verdict}</div>
      ${data.summaryTableMarkdown ? `<pre class="summary-table">${escapeHtml(data.summaryTableMarkdown)}</pre>` : ""}
      ${paramsHtml}
      ${flowsHtml}
      ${data.dashboardUrl ? `<a href="${data.dashboardUrl}" target="_blank" rel="noopener" class="result-link">Open HTML dashboard</a>` : ""}
    `;
  }

  chrome.storage.local.get("lastRunResult", (o) => {
    render(o.lastRunResult || null);
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    chrome.storage.local.remove("lastRunResult", () => {
      chrome.tabs.create({ url: DEFAULT_APP_URL });
    });
  });
})();
