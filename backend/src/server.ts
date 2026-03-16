import "dotenv/config";
import path from "path";
import express from "express";
import cors from "cors";
import { createProxyMiddleware } from "http-proxy-middleware";
import { DEFAULTS_BY_TYPE, type TestType } from "./config/defaults";
import { generateAgentPlan } from "./jmeterPlan";
import type { FlowDefinition, UserInput } from "./types";
import { buildAutoPlanConfig, type AutoPlanRequest } from "./autoPlanner";
import { writeJmxAndRun } from "./jmeterRunner";

const app = express();
const isDev = process.env.NODE_ENV === "development";

// In-memory flow recording sessions: recordingId -> { urls: string[]; baseUrl?: string }
const recordingSessions = new Map<string, { urls: string[]; baseUrl?: string }>();
const RECORDING_TTL_MS = 60 * 60 * 1000;

function isValidHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function urlMatchesBaseUrl(url: string, baseUrl: string): boolean {
  try {
    const u = new URL(url);
    const b = new URL(baseUrl);
    if (u.origin !== b.origin) return false;
    const bPath = (b.pathname || "/").replace(/\/+$/, "") || "/";
    const uPath = (u.pathname || "/").replace(/\/+$/, "") || "/";
    return bPath === "/" || uPath === bPath || uPath.startsWith(bPath + "/");
  } catch {
    return false;
  }
}

app.use(
  cors({
    origin: true,
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use("/artifacts", express.static(path.join(process.cwd(), "artifacts")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get("/api/defaults", (_req, res) => {
  res.json(DEFAULTS_BY_TYPE);
});

// --- Flow recording (screen recorder) API ---
app.post("/api/recording/start", (req, res) => {
  const body = req.body as { baseUrl?: string };
  const baseUrl =
    typeof body?.baseUrl === "string" && isValidHttpUrl(body.baseUrl)
      ? body.baseUrl.replace(/\/+$/, "")
      : undefined;
  const recordingId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  recordingSessions.set(recordingId, { urls: [], baseUrl });
  setTimeout(() => recordingSessions.delete(recordingId), RECORDING_TTL_MS);
  res.json({ recordingId, baseUrl: baseUrl || undefined });
});

app.get("/api/recording/active", (_req, res) => {
  const [recordingId] = recordingSessions.keys();
  if (!recordingId) return res.json({});
  const session = recordingSessions.get(recordingId);
  res.json({ recordingId, baseUrl: session?.baseUrl });
});

app.get("/api/recording/status", (req, res) => {
  const { recordingId: id } = req.query;
  if (id && typeof id === "string") {
    const session = recordingSessions.get(id);
    if (!session) return res.json({});
    return res.json({ recordingId: id, count: session.urls.length });
  }
  const [recordingId] = recordingSessions.keys();
  if (!recordingId) return res.json({});
  const session = recordingSessions.get(recordingId)!;
  res.json({ recordingId, count: session.urls.length });
});

app.post("/api/recording/url", (req, res) => {
  const { recordingId, url, title } = req.body as { recordingId?: string; url?: string; title?: string };
  if (!recordingId || !url || !isValidHttpUrl(url)) {
    return res.status(400).json({ error: "recordingId and valid url required." });
  }
  const session = recordingSessions.get(recordingId);
  if (!session) return res.status(404).json({ error: "Recording session not found." });
  const trimmed = url.split("#")[0].replace(/\/+$/, "") || url;
  if (session.baseUrl && !urlMatchesBaseUrl(trimmed, session.baseUrl)) {
    return res.json({ ok: true, count: session.urls.length, skipped: true });
  }
  if (!session.urls.includes(trimmed)) session.urls.push(trimmed);
  res.json({ ok: true, count: session.urls.length });
});

app.post("/api/recording/stop", (req, res) => {
  const { recordingId } = req.body as { recordingId?: string };
  if (!recordingId) return res.status(400).json({ error: "recordingId required." });
  const session = recordingSessions.get(recordingId);
  if (!session) return res.status(404).json({ error: "Recording session not found." });
  recordingSessions.delete(recordingId);
  const flows = session.urls.map((url) => ({
    url,
    method: "GET" as const,
    label: new URL(url).pathname || "/"
  }));
  res.json({ urls: session.urls, flows });
});

app.post("/api/plan", async (req, res) => {
  try {
    const body: UserInput = req.body;

    if (!body.targetUrl || !body.httpMethod || !body.testType) {
      return res.status(400).json({
        error: "targetUrl, httpMethod and testType are required."
      });
    }

    const plan = await generateAgentPlan(body);
    res.json(plan);
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({
      error: "Failed to generate plan",
      details: err instanceof Error ? err.message : String(err)
    });
  }
});

app.post("/api/auto-plan", async (req, res) => {
  try {
    const body = req.body as Partial<AutoPlanRequest>;

    if (!body.baseUrl || !body.journeyDescription) {
      return res.status(400).json({
        error: "baseUrl and journeyDescription are required."
      });
    }

    const autoConfig = await buildAutoPlanConfig({
      baseUrl: body.baseUrl,
      journeyDescription: body.journeyDescription,
      testGoal: body.testGoal,
      threads: body.threads,
      rampUpSeconds: body.rampUpSeconds,
      durationSeconds: body.durationSeconds,
      minThinkTimeMs: body.minThinkTimeMs,
      maxThinkTimeMs: body.maxThinkTimeMs
    });

    res.json({
      resolvedParams: autoConfig.userInput,
      candidateFlows: autoConfig.userInput.flows || [],
      aiExplanation: autoConfig.explanation
    });
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({
      error: "Failed to auto-generate and run plan",
      details: err instanceof Error ? err.message : String(err)
    });
  }
});

app.post("/api/auto-plan-run", async (req, res) => {
  try {
    const body = req.body as {
      baseUrl: string;
      testGoal: TestType;
      overrides?: {
        threads?: number;
        rampUpSeconds?: number;
        durationSeconds?: number;
        minThinkTimeMs?: number;
        maxThinkTimeMs?: number;
      };
      flows: FlowDefinition[];
    };

    if (!body.baseUrl || !body.testGoal || !body.flows || !body.flows.length) {
      return res.status(400).json({
        error: "baseUrl, testGoal and at least one flow are required."
      });
    }

    const defaults = DEFAULTS_BY_TYPE[body.testGoal];

    const userInput: UserInput = {
      targetUrl: body.flows[0].url,
      httpMethod: "GET",
      testType: body.testGoal,
      useDefaults: !body.overrides,
      flows: body.flows,
      threads: body.overrides?.threads ?? defaults.threads,
      rampUpSeconds: body.overrides?.rampUpSeconds ?? defaults.rampUpSeconds,
      durationSeconds: body.overrides?.durationSeconds ?? defaults.durationSeconds,
      minThinkTimeMs: body.overrides?.minThinkTimeMs ?? defaults.thinkTimeMsRange[0],
      maxThinkTimeMs: body.overrides?.maxThinkTimeMs ?? defaults.thinkTimeMsRange[1],
      expectedStatusCodes: [200]
    };

    const plan = await generateAgentPlan(userInput);
    const { artifacts, metrics } = await writeJmxAndRun(plan.jmx);

    let verdict = "UNKNOWN";
    if (metrics) {
      verdict =
        metrics.overall.errorRate > 1 || metrics.overall.p95Ms > 1000 ? "FAIL" : "PASS";
    }

    const summaryTableMarkdown =
      metrics &&
      [
        "| Metric          | Value        |",
        "| --------------- | ------------ |",
        `| Verdict         | ${verdict}   |`,
        `| Avg (ms)        | ${metrics.overall.avgMs.toFixed(1)} |`,
        `| P95 (ms)        | ${metrics.overall.p95Ms.toFixed(1)} |`,
        `| Error Rate (%)  | ${metrics.overall.errorRate.toFixed(2)} |`,
        `| Throughput (r/s)| ${metrics.overall.throughputPerSec.toFixed(2)} |`
      ].join("\n");

    const runId = path.basename(artifacts.baseDir);
    const dashboardUrl = `${req.protocol}://${req.get("host") || `localhost:${process.env.PORT || 4000}`}/artifacts/${runId}/html-dashboard/index.html`;

    res.json({
      artifacts,
      metrics,
      verdict,
      summaryTableMarkdown,
      resolvedParams: plan.resolvedParams,
      flows: userInput.flows,
      dashboardUrl
    });
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({
      error: "Failed to auto-generate and run plan",
      details: err instanceof Error ? err.message : String(err)
    });
  }
});

const port = Number(process.env.PORT || 4000);

if (isDev) {
  const viteDevUrl = process.env.VITE_DEV_URL || "http://localhost:5173";
  const viteProxy = createProxyMiddleware({
    target: viteDevUrl,
    changeOrigin: true,
    ws: true
  });
  app.use((req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/artifacts")) {
      return next();
    }
    return viteProxy(req, res, next);
  });
  // eslint-disable-next-line no-console
  console.log(
    `Combined server: open http://localhost:${port} (API + frontend via proxy to ${viteDevUrl})`
  );
} else {
  // eslint-disable-next-line no-console
  console.log(`Performance AI agent backend listening at http://localhost:${port}`);
}

app.listen(port, () => {});

