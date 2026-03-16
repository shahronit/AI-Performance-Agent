export type TestType =
  | "SMOKE"
  | "LOAD"
  | "NORMAL_LOAD"
  | "PEAK"
  | "STRESS";

export interface TestDefaults {
  threads: number;
  rampUpSeconds: number;
  durationSeconds?: number;
  loopCount?: number;
  thinkTimeMsRange: [number, number];
  description: string;
}

export const DEFAULTS_BY_TYPE: Record<TestType, TestDefaults> = {
  SMOKE: {
    threads: 5,
    rampUpSeconds: 10,
    durationSeconds: 120,
    thinkTimeMsRange: [500, 1500],
    description: "Quick sanity check with few users and short duration."
  },
  LOAD: {
    threads: 100,
    rampUpSeconds: 30,
    durationSeconds: 1000,
    thinkTimeMsRange: [1000, 3000],
    description: "Expected steady-state load similar to production."
  },
  NORMAL_LOAD: {
    threads: 50,
    rampUpSeconds: 60,
    durationSeconds: 1000,
    thinkTimeMsRange: [800, 2500],
    description: "Day-to-day normal usage pattern."
  },
  PEAK: {
    threads: 300,
    rampUpSeconds: 120,
    durationSeconds: 1800,
    thinkTimeMsRange: [700, 2000],
    description: "Short-lived peak traffic like campaigns or events."
  },
  STRESS: {
    threads: 500,
    rampUpSeconds: 180,
    durationSeconds: 1000,
    thinkTimeMsRange: [500, 1500],
    description: "Push system beyond normal limits to find breaking point."
  }
};

