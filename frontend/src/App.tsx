import React, { useState, useEffect } from "react";

type TestType = "SMOKE" | "LOAD" | "NORMAL_LOAD" | "PEAK" | "STRESS";

interface AutoPlanResponse {
  resolvedParams: {
    threads?: number;
    rampUpSeconds?: number;
    durationSeconds?: number;
    minThinkTimeMs?: number;
    maxThinkTimeMs?: number;
  };
  candidateFlows: {
    label?: string;
    url: string;
    method?: string;
  }[];
  aiExplanation: string;
}

interface AutoRunResponse {
  artifacts: {
    baseDir: string;
    jmxPath: string;
    jtlPath: string;
    htmlDir: string;
  };
  dashboardUrl?: string;
  metrics: {
    overall: {
      avgMs: number;
      p95Ms: number;
      errorRate: number;
      throughputPerSec: number;
    };
  } | null;
  verdict: string;
  summaryTableMarkdown: string;
  resolvedParams?: {
    threads: number;
    rampUpSeconds: number;
    durationSeconds?: number;
    loopCount?: number;
    thinkTimeMsRange: [number, number];
  };
  flows?: {
    label?: string;
    url: string;
    method?: string;
  }[];
}

const API_BASE =
  (import.meta.env.VITE_API_BASE ?? (typeof window !== "undefined" ? window.location.origin : ""))
    .replace(/\/$/, "");

const App: React.FC = () => {
  const [baseUrl, setBaseUrl] = useState("");
  const [journey, setJourney] = useState("");
  const [testGoal, setTestGoal] = useState<TestType>("LOAD");

  const [customize, setCustomize] = useState(false);
  const [threads, setThreads] = useState<number | "">("");
  const [rampUp, setRampUp] = useState<number | "">("");
  const [duration, setDuration] = useState<number | "">("");
  const [minThink, setMinThink] = useState<number | "">("");
  const [maxThink, setMaxThink] = useState<number | "">("");

  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<AutoPlanResponse | null>(null);
  const [selectedFlows, setSelectedFlows] = useState<boolean[]>([]);
  const [runResult, setRunResult] = useState<AutoRunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [recordingCount, setRecordingCount] = useState(0);
  const recordingPollRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const discoverFlows = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setPlan(null);
    setRunResult(null);

    try {
      const body: any = {
        baseUrl,
        journeyDescription: journey,
        testGoal
      };

      if (customize) {
        if (threads !== "") body.threads = Number(threads);
        if (rampUp !== "") body.rampUpSeconds = Number(rampUp);
        if (duration !== "") body.durationSeconds = Number(duration);
        if (minThink !== "") body.minThinkTimeMs = Number(minThink);
        if (maxThink !== "") body.maxThinkTimeMs = Number(maxThink);
      }

      const resp = await fetch(`${API_BASE}/api/auto-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json.error || resp.statusText);
      }

      const data = (await resp.json()) as AutoPlanResponse;
      setPlan(data);
      setSelectedFlows(data.candidateFlows.map(() => true));
    } catch (err: any) {
      setError(err.message || "Failed to auto-plan flows");
    } finally {
      setLoading(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    const baseUrlToUse = baseUrl.trim() || undefined;
    try {
      const resp = await fetch(`${API_BASE}/api/recording/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: baseUrlToUse || undefined })
      });
      if (!resp.ok) throw new Error("Failed to start recording");
      const { recordingId: id } = await resp.json();
      setRecordingId(id);
      setRecordingCount(0);
      // If base URL is set, open it so user can browse (only matching URLs will be recorded).
      // Desktop app: open in default browser; web app: open in new tab.
      if (baseUrlToUse && typeof window !== "undefined") {
        const openUrl = (window as unknown as { electronAPI?: { openExternalUrl?: (u: string) => void } }).electronAPI?.openExternalUrl;
        if (openUrl) {
          openUrl(baseUrlToUse);
        } else {
          window.open(baseUrlToUse, "_blank", "noopener,noreferrer");
        }
      }
      // Capture current page URL only if it matches base (or no base filter)
      const currentUrl = typeof window !== "undefined" ? window.location.href : "";
      if (currentUrl && (currentUrl.startsWith("http:") || currentUrl.startsWith("https:"))) {
        try {
          await fetch(`${API_BASE}/api/recording/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ recordingId: id, url: currentUrl, title: document.title || "" })
          });
        } catch (_) {}
      }
    } catch (err: any) {
      setError(err.message || "Failed to start recording");
    }
  };

  const stopRecording = async () => {
    if (!recordingId) return;
    setLoading(true);
    setError(null);
    if (recordingPollRef.current) {
      clearInterval(recordingPollRef.current);
      recordingPollRef.current = null;
    }
    try {
      const resp = await fetch(`${API_BASE}/api/recording/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordingId })
      });
      if (!resp.ok) throw new Error("Failed to stop recording");
      const { flows } = await resp.json();
      setRecordingId(null);
      setRecordingCount(0);
      if (flows && flows.length > 0) {
        setPlan({
          candidateFlows: flows,
          resolvedParams: {},
          aiExplanation: "Flows captured from screen recording."
        });
        setSelectedFlows(flows.map(() => true));
        if (!baseUrl && flows[0]?.url) {
          try {
            setBaseUrl(new URL(flows[0].url).origin);
          } catch (_) {}
        }
      } else {
        setError("No URLs were captured. Browse with the Chrome extension installed while recording.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to stop recording");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!recordingId) return;
    const poll = () => {
      fetch(`${API_BASE}/api/recording/status?recordingId=${encodeURIComponent(recordingId)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.count !== undefined) setRecordingCount(d.count);
        })
        .catch(() => {});
    };
    poll();
    recordingPollRef.current = setInterval(poll, 2000);
    return () => {
      if (recordingPollRef.current) clearInterval(recordingPollRef.current);
    };
  }, [recordingId]);

  /** Reset only the request card: flows, recording, error. Keeps form values and results. */
  const resetRequestArea = () => {
    setPlan(null);
    setRecordingId(null);
    setSelectedFlows([]);
    setError(null);
    setRecordingCount(0);
    if (recordingPollRef.current) {
      clearInterval(recordingPollRef.current);
      recordingPollRef.current = null;
    }
  };

  /** Reset only the results card: clear run result. Keeps plan and request state. */
  const resetResultsArea = () => {
    setRunResult(null);
  };

  const runTest = async () => {
    if (!plan) return;

    const flowsToUse = plan.candidateFlows.filter((_, idx) => selectedFlows[idx]);
    if (!flowsToUse.length) {
      setError("Please select at least one flow to run.");
      return;
    }

    setLoading(true);
    setError(null);
    setRunResult(null);

    try {
      const overrides =
        customize && (threads || rampUp || duration || minThink || maxThink)
          ? {
              threads: threads === "" ? undefined : Number(threads),
              rampUpSeconds: rampUp === "" ? undefined : Number(rampUp),
              durationSeconds: duration === "" ? undefined : Number(duration),
              minThinkTimeMs: minThink === "" ? undefined : Number(minThink),
              maxThinkTimeMs: maxThink === "" ? undefined : Number(maxThink)
            }
          : undefined;

      const body: any = {
        baseUrl,
        testGoal,
        overrides,
        flows: flowsToUse
      };

      const resp = await fetch(`${API_BASE}/api/auto-plan-run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json.error || resp.statusText);
      }

      const data = (await resp.json()) as AutoRunResponse;
      setRunResult(data);
    } catch (err: any) {
      setError(err.message || "Failed to run test");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>AI Performance Agent</h1>
        <p>From base URL + journey description to JMeter run, reports and AI summary.</p>
      </header>

      <main className="layout">
        <section className="card">
          <div className="card-header-row">
            <h2>High-level test request</h2>
            {(plan || recordingId) && (
              <button
                type="button"
                className="secondary-btn reset-btn"
                onClick={resetRequestArea}
                disabled={loading}
                title="Clear flows and recording; keep config and results"
              >
                Reset Test Config
              </button>
            )}
          </div>

          <form className="form" onSubmit={(e) => { e.preventDefault(); discoverFlows(e); }}>
            <label>
              Base / target URL
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://your-app.com"
              />
            </label>

            <label>
              Basic user journey (free text)
              <textarea
                rows={5}
                value={journey}
                onChange={(e) => setJourney(e.target.value)}
                placeholder="Example: User visits home page, opens product listing, views a product, adds to cart, and completes checkout."
              />
              <span className="muted">
                Describe the main flow(s) a real user would take. With &quot;Discover flows&quot;, the agent
                uses this same config to automate navigation, find all relevant areas, and list them
                for you to confirm (no manual browsing).
              </span>
            </label>

            <label>
              Test goal
              <select value={testGoal} onChange={(e) => setTestGoal(e.target.value as TestType)}>
                <option value="SMOKE">Smoke Test</option>
                <option value="LOAD">Load Test</option>
                <option value="NORMAL_LOAD">Normal Load Test</option>
                <option value="PEAK">Peak Test</option>
                <option value="STRESS">Stress Test</option>
              </select>
            </label>

            <div className="toggle-row">
              <label>
                <input
                  type="checkbox"
                  checked={customize}
                  onChange={(e) => setCustomize(e.target.checked)}
                />
                Override default load parameters for this test goal
              </label>
            </div>

            {customize && (
              <fieldset className="fieldset">
                <legend>Optional overrides</legend>
                <div className="grid-2">
                  <label>
                    Threads (users)
                    <input
                      type="number"
                      min={1}
                      value={threads}
                      onChange={(e) =>
                        setThreads(e.target.value === "" ? "" : Number(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Ramp-up (seconds)
                    <input
                      type="number"
                      min={1}
                      value={rampUp}
                      onChange={(e) =>
                        setRampUp(e.target.value === "" ? "" : Number(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Duration (seconds)
                    <input
                      type="number"
                      min={1}
                      value={duration}
                      onChange={(e) =>
                        setDuration(e.target.value === "" ? "" : Number(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Think time min (ms)
                    <input
                      type="number"
                      min={0}
                      value={minThink}
                      onChange={(e) =>
                        setMinThink(e.target.value === "" ? "" : Number(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Think time max (ms)
                    <input
                      type="number"
                      min={0}
                      value={maxThink}
                      onChange={(e) =>
                        setMaxThink(e.target.value === "" ? "" : Number(e.target.value))
                      }
                    />
                  </label>
                </div>
              </fieldset>
            )}

            {/* Step 1: Get flows (choose one) — only when no plan and not recording */}
            {!recordingId && !plan && (
              <div className="action-group">
                <p className="muted action-label">Get flows (choose one)</p>
                <div className="button-row">
                  <button type="submit" className="primary-btn" disabled={loading}>
                    {loading ? "Discovering..." : "Discover flows from journey"}
                  </button>
                  <button
                    type="button"
                    className="primary-btn primary-btn-alt"
                    onClick={startRecording}
                    disabled={loading}
                  >
                    Start flow recording
                  </button>
                </div>
                <p className="muted hint-inline">
                  Discover: agent navigates from journey. Record: you browse; extension captures URLs.
                </p>
              </div>
            )}

            {/* Recording in progress */}
            {recordingId && (
              <div className="recording-active-notice action-group">
                <p>
                  Recording… <strong>{recordingCount}</strong> URL{recordingCount !== 1 ? "s" : ""} captured.
                </p>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={stopRecording}
                  disabled={loading}
                >
                  {loading ? "Stopping…" : "Stop and use flows"}
                </button>
              </div>
            )}
          </form>

          {error && <p className="error">{error}</p>}

          {/* Step 2: Confirm flows and run — expandable */}
          {plan && (
            <details className="confirm-flows-details" open>
              <summary>Confirm flows for this journey ({plan.candidateFlows.length})</summary>
              <p className="muted">
                Select the flows you want to include in the performance test.
              </p>
              <ul className="flows-list">
                {plan.candidateFlows.map((f, idx) => (
                  <li key={`${f.url}-${idx}`} className="flow-row">
                    <label>
                      <input
                        type="checkbox"
                        className="flow-checkbox"
                        checked={selectedFlows[idx]}
                        onChange={(e) => {
                          const next = [...selectedFlows];
                          next[idx] = e.target.checked;
                          setSelectedFlows(next);
                        }}
                      />
                      <span className="flow-step">Step {idx + 1}:</span>
                      <span className="flow-url">{f.url}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="primary-btn"
                onClick={runTest}
                disabled={loading}
              >
                {loading ? "Running test..." : "Run test with selected flows"}
              </button>
            </details>
          )}
        </section>

        <section className="card">
          <div className="card-header-row">
            <h2>Results & AI summary</h2>
            {runResult && (
              <button
                type="button"
                className="secondary-btn reset-btn"
                onClick={resetResultsArea}
                disabled={loading}
                title="Clear results only; keep config and flows"
              >
                Reset Test Config
              </button>
            )}
          </div>
          {!runResult && (
            <p className="muted">
              Provide a base URL and journey, discover flows, then run the test to see a summary
              here.
            </p>
          )}

          {runResult && (
            <>
              <h3>Verdict</h3>
              <p className={runResult.verdict === "PASS" ? "muted" : "error"}>
                {runResult.verdict}
              </p>

              {runResult.summaryTableMarkdown && (
                <>
                  <h3>Summary table</h3>
                  <pre className="code-block">
                    <code>{runResult.summaryTableMarkdown}</code>
                  </pre>
                </>
              )}

              {runResult.resolvedParams && (
                <>
                  <h3>Resolved load parameters</h3>
                  <ul>
                    <li>Threads: {runResult.resolvedParams.threads}</li>
                    <li>Ramp-up: {runResult.resolvedParams.rampUpSeconds} seconds</li>
                    {runResult.resolvedParams.durationSeconds && (
                      <li>Duration: {runResult.resolvedParams.durationSeconds} seconds</li>
                    )}
                    <li>
                      Think time: {runResult.resolvedParams.thinkTimeMsRange[0]}–
                      {runResult.resolvedParams.thinkTimeMsRange[1]} ms
                    </li>
                  </ul>
                </>
              )}

              {runResult.flows && runResult.flows.length > 0 && (
                <details className="result-details">
                  <summary>Discovered flows / endpoints ({runResult.flows.length})</summary>
                  <ul className="flows-list flows-list-results">
                    {runResult.flows.map((f, idx) => (
                      <li key={`${f.url}-${idx}`} className="flow-row">
                        <span className="flow-step">Step {idx + 1}:</span>
                        <span className="flow-url">{f.url}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {runResult.metrics && (
                <>
                  <h3>Overall metrics</h3>
                  <ul>
                    <li>Average response time: {runResult.metrics.overall.avgMs.toFixed(1)} ms</li>
                    <li>95th percentile: {runResult.metrics.overall.p95Ms.toFixed(1)} ms</li>
                    <li>Error rate: {runResult.metrics.overall.errorRate.toFixed(2)} %</li>
                    <li>
                      Throughput: {runResult.metrics.overall.throughputPerSec.toFixed(2)}{" "}
                      requests/sec
                    </li>
                  </ul>
                </>
              )}

              <h3>Artifacts</h3>
              <ul>
                <li>Plan (.jmx): {runResult.artifacts.jmxPath}</li>
                <li>Results (.jtl / CSV): {runResult.artifacts.jtlPath}</li>
                <li>HTML dashboard directory: {runResult.artifacts.htmlDir}</li>
              </ul>
              {runResult.dashboardUrl && (
                <p>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => window.open(runResult.dashboardUrl!, "_blank")}
                  >
                    Open HTML dashboard
                  </button>
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
};

export default App;

