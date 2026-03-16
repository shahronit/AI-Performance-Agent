import { mkdirSync, writeFileSync, readFileSync } from "fs";
import { join } from "path";
import { spawn } from "child_process";

export interface JMeterRunArtifacts {
  baseDir: string;
  jmxPath: string;
  jtlPath: string;
  htmlDir: string;
}

export interface ParsedMetrics {
  overall: {
    avgMs: number;
    p95Ms: number;
    errorRate: number;
    throughputPerSec: number;
  };
}

export async function writeJmxAndRun(jmxContent: string): Promise<{
  artifacts: JMeterRunArtifacts;
  metrics: ParsedMetrics | null;
}> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const baseDir = join(process.cwd(), "artifacts", `run-${timestamp}`);

  mkdirSync(baseDir, { recursive: true });

  const jmxPath = join(baseDir, "plan.jmx");
  const jtlPath = join(baseDir, "results.jtl");
  const htmlDir = join(baseDir, "html-dashboard");

  writeFileSync(jmxPath, jmxContent, "utf8");

  const cmd = process.env.JMETER_PATH || "jmeter";
  const args = [
    "-n",
    "-t",
    jmxPath,
    "-l",
    jtlPath,
    "-e",
    "-o",
    htmlDir,
    "-Jjmeter.save.saveservice.output_format=csv"
  ];

  await runCommand(cmd, args, baseDir);

  let metrics: ParsedMetrics | null = null;
  try {
    metrics = parseJtlForSummary(jtlPath);
  } catch {
    metrics = null;
  }

  return {
    artifacts: { baseDir, jmxPath, jtlPath, htmlDir },
    metrics
  };
}

function runCommand(cmd: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: "inherit" });

    child.on("error", (err) => {
      reject(err);
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`JMeter exited with code ${code}`));
      }
    });
  });
}

function parseJtlForSummary(jtlPath: string): ParsedMetrics {
  const raw = readFileSync(jtlPath, "utf8");
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("No JTL data to parse");
  }

  const header = lines[0].split(",");
  const timeIdx = header.indexOf("elapsed");
  const successIdx = header.indexOf("success");
  const tsIdx = header.indexOf("timeStamp");

  if (timeIdx === -1 || successIdx === -1 || tsIdx === -1) {
    throw new Error("Unexpected JTL format");
  }

  const samples: { elapsed: number; success: boolean; ts: number }[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",");
    if (cols.length <= Math.max(timeIdx, successIdx, tsIdx)) continue;
    const elapsed = Number(cols[timeIdx]);
    const success = cols[successIdx].toLowerCase() === "true";
    const ts = Number(cols[tsIdx]);
    if (Number.isFinite(elapsed) && Number.isFinite(ts)) {
      samples.push({ elapsed, success, ts });
    }
  }

  if (!samples.length) {
    throw new Error("No valid samples");
  }

  const sorted = [...samples].sort((a, b) => a.elapsed - b.elapsed);
  const count = sorted.length;
  const sum = sorted.reduce((acc, s) => acc + s.elapsed, 0);
  const p95 = percentile(sorted, 0.95);

  const errors = sorted.filter((s) => !s.success).length;
  const errorRate = (errors / count) * 100;

  const minTs = Math.min(...sorted.map((s) => s.ts));
  const maxTs = Math.max(...sorted.map((s) => s.ts));
  const durationSec = Math.max((maxTs - minTs) / 1000, 1);
  const throughputPerSec = count / durationSec;

  return {
    overall: {
      avgMs: sum / count,
      p95Ms: p95,
      errorRate,
      throughputPerSec
    }
  };
}

function percentile(sorted: { elapsed: number }[], p: number): number {
  const idx = Math.floor(p * (sorted.length - 1));
  return sorted[idx].elapsed;
}

