import type { FlowDefinition, UserInput } from "./types";
import { DEFAULTS_BY_TYPE, type TestType } from "./config/defaults";
import { getBehaviorNotes } from "./llm";
import { discoverFlows } from "./crawler";
import { orderFlowsByJourney } from "./journeyFlows";

export interface AutoPlanRequest {
  baseUrl: string;
  journeyDescription: string;
  testGoal?: TestType;
  // Optional overrides, if the user does not want defaults
  threads?: number;
  rampUpSeconds?: number;
  durationSeconds?: number;
  minThinkTimeMs?: number;
  maxThinkTimeMs?: number;
}

export interface AutoPlanConfig {
  userInput: UserInput;
  explanation: string;
}

export async function buildAutoPlanConfig(req: AutoPlanRequest): Promise<AutoPlanConfig> {
  const testType: TestType = req.testGoal ?? "LOAD";

  const systemPrompt =
    "You are a senior performance engineer. " +
    "Given a base URL and a high-level user journey description, produce a concise JSON configuration " +
    "for a JMeter test. Only output valid JSON. Do not add comments or explanations.";

  const userPrompt = `
Base URL: ${req.baseUrl}
Journey: ${req.journeyDescription}
Desired test goal: ${testType}

Return JSON with this shape:
{
  "flows": [
    { "label": "Home", "method": "GET", "url": "https://..." },
    { "label": "Products", "method": "GET", "url": "https://..." }
  ],
  "overrides": {
    "threads": 100,
    "rampUpSeconds": 600,
    "durationSeconds": 1800,
    "minThinkTimeMs": 800,
    "maxThinkTimeMs": 2500
  },
  "assertions": {
    "expectedStatusCodes": [200],
    "maxResponseTimeMs": 1000,
    "textMustContain": ["OK"]
  },
  "explanation": "Short human readable reasoning about the chosen config."
}
`;

  const notes = await getBehaviorNotes(
    `${systemPrompt}\n\nUser:\n${userPrompt}\n\nIMPORTANT: Only output JSON.`
  );

  // The current getBehaviorNotes returns bullet points text, not JSON.
  // For now we approximate by falling back to defaults and using the first URL only.
  // This can later be replaced with a dedicated JSON-producing LLM call.

  const base = new URL(req.baseUrl);
  const normalizedBaseUrl = `${base.protocol}//${base.host}${base.pathname || "/"}`;

  let flows: FlowDefinition[];
  try {
    flows = await discoverFlows(normalizedBaseUrl, req.journeyDescription);
    flows = orderFlowsByJourney(flows, req.journeyDescription);
  } catch {
    flows = [
      {
        label: "Base URL",
        url: normalizedBaseUrl,
        method: "GET"
      }
    ];
  }

  const defaults = DEFAULTS_BY_TYPE[testType];

  const userInput: UserInput = {
    targetUrl: flows[0]?.url ?? normalizedBaseUrl,
    httpMethod: "GET",
    testType,
    useDefaults: true,
    flows,
    threads: req.threads ?? defaults.threads,
    rampUpSeconds: req.rampUpSeconds ?? defaults.rampUpSeconds,
    durationSeconds: req.durationSeconds ?? defaults.durationSeconds,
    minThinkTimeMs: req.minThinkTimeMs ?? defaults.thinkTimeMsRange[0],
    maxThinkTimeMs: req.maxThinkTimeMs ?? defaults.thinkTimeMsRange[1],
    expectedStatusCodes: [200],
    maxResponseTimeMs: 1000,
    textMustContain: []
  };

  const explanation =
    notes.join(" ") ||
    "Used default threads, ramp-up, duration and think time for the chosen test goal.";

  return {
    userInput,
    explanation
  };
}

