import type { TestType } from "./config/defaults";

export interface FlowDefinition {
  label?: string;
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
}

export interface UserInput {
  targetUrl: string;
  httpMethod: "GET" | "POST" | "PUT" | "DELETE";
  payloadJson?: string;
  headers?: Record<string, string>;
  testType: TestType;
  useDefaults: boolean;

  // List of flows/endpoints to hit in this test.
  // If omitted, the single targetUrl + httpMethod will be used.
  flows?: FlowDefinition[];

  // Optional overrides
  threads?: number;
  rampUpSeconds?: number;
  durationSeconds?: number;
  loopCount?: number;
  minThinkTimeMs?: number;
  maxThinkTimeMs?: number;

  // Assertions
  expectedStatusCodes?: number[];
  maxResponseTimeMs?: number;
  textMustContain?: string[];
}

export interface AgentPlan {
  resolvedParams: {
    threads: number;
    rampUpSeconds: number;
    durationSeconds?: number;
    loopCount?: number;
    thinkTimeMsRange: [number, number];
  };
  assertions: {
    statusCodes: number[];
    maxResponseTimeMs?: number;
    textMustContain: string[];
  };
  behaviorNotes: string[];
  jmx: string;
}

