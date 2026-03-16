import type { FlowDefinition } from "./types";

const STOP_WORDS = new Set([
  "a", "an", "the", "to", "and", "or", "then", "user", "page", "go", "goes",
  "visit", "visits", "open", "opens", "view", "views", "click", "clicks",
  "navigate", "flow", "steps", "describe", "description", "test", "run"
]);

/**
 * Extract meaningful keywords from the user's journey description
 * for matching against discovered URLs/labels.
 */
function extractJourneyKeywords(journeyDescription: string): string[] {
  const lower = journeyDescription.toLowerCase();
  const words = lower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const unique = [...new Set(words)].filter(
    (w) => w.length > 1 && !STOP_WORDS.has(w)
  );
  return unique;
}

/**
 * Score a flow by how well its URL and label match the journey keywords.
 * Higher = better match to the user's described flow.
 */
function scoreFlow(flow: FlowDefinition, keywords: string[]): number {
  const text = `${flow.label || ""} ${flow.url}`.toLowerCase();
  let score = 0;
  for (const kw of keywords) {
    if (text.includes(kw)) score += 1;
    // Boost for path segment match (e.g. /categories/FISH vs "fish")
    try {
      const pathPart = new URL(flow.url).pathname;
      if (pathPart.toLowerCase().includes(kw)) score += 2;
    } catch {
      // ignore
    }
  }
  return score;
}

/**
 * Reorder and optionally filter discovered flows so that flows matching
 * the user's journey description appear first (and are preferred).
 * Base URL (root) is kept first; then flows sorted by journey relevance.
 */
export function orderFlowsByJourney(
  flows: FlowDefinition[],
  journeyDescription: string
): FlowDefinition[] {
  if (!journeyDescription.trim() || flows.length <= 1) return flows;

  const keywords = extractJourneyKeywords(journeyDescription);
  if (keywords.length === 0) return flows;

  const baseUrlFlow = flows[0];
  const rest = flows.slice(1);

  const scored = rest.map((f) => ({ flow: f, score: scoreFlow(f, keywords) }));
  scored.sort((a, b) => b.score - a.score);

  // Put base URL first, then high-scoring (journey-relevant) flows, then the rest
  const ordered = [baseUrlFlow, ...scored.map((s) => s.flow)];

  return ordered;
}
