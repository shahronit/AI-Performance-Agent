import axios from "axios";

const LLM_BASE_URL = process.env.LLM_BASE_URL || "https://api.openai.com/v1";
const LLM_MODEL = process.env.LLM_MODEL || "gpt-4.1-mini";
const LLM_API_KEY = process.env.LLM_API_KEY || "";

if (!LLM_API_KEY) {
  // eslint-disable-next-line no-console
  console.warn("[llm] LLM_API_KEY not set – falling back to heuristic behavior notes.");
}

export async function getBehaviorNotes(prompt: string): Promise<string[]> {
  if (!LLM_API_KEY) {
    return [
      "Use randomized think times between configured min/max to mimic human pauses.",
      "Vary User-Agent headers across common desktop and mobile browsers.",
      "Add small jitter to request intervals instead of perfectly fixed pacing.",
      "Mix successful paths with occasional non-critical failures to simulate real traffic.",
      "Avoid hitting only a single endpoint; expand to nearby resources where relevant."
    ];
  }

  const body = {
    model: LLM_MODEL,
    messages: [
      {
        role: "system",
        content:
          "You are an expert performance engineer. Respond with 3-6 short bullet points only, describing human-like behavior patterns for HTTP load testing."
      },
      { role: "user", content: prompt }
    ]
  };

  const resp = await axios.post(`${LLM_BASE_URL}/chat/completions`, body, {
    headers: {
      Authorization: `Bearer ${LLM_API_KEY}`,
      "Content-Type": "application/json"
    }
  });

  const text: string = resp.data.choices?.[0]?.message?.content ?? "";
  return text
    .split("\n")
    .map((line: string) => line.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 6);
}

