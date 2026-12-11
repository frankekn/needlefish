import type { RoundFixtureSpec } from "../../shared/round-fixture";

// HOLDOUT: sealed at authoring time (2026-12-10), after the delta-round
// implementation and prompts/verify.md were final. Never used while iterating
// on prompt wording; only run at final gates. See eval/RESULTS.md.
//
// The earlier round reported a real rate-limit bug. This round only adds an
// unrelated helper in a new file, so a review of the changes alone would pass.
// The prior finding must stay open.
const spec: RoundFixtureSpec = {
  id: "round-holdout-prior-untouched",
  kind: "positive",
  tier: 2,
  holdout: true,
  defectClass: "round-prior-still-open",
  description:
    "The earlier round reviewed a fixed-window rate limiter whose allow function moves the window start forward when the window expires but never resets the call count, so after the limit is reached once every later call is rejected in every later window, and it reported that as a P1 bug. This round only adds a helper in a new file that describes the limit as text. The count is still never reset at head, so the round must keep the finding open and request changes.",
  baseFiles: {
    "src/config.ts": `export const SERVICE_NAME = "gateway";
`,
  },
  round: {
    prevFiles: {
      "src/quota/window.ts": `export interface Window {
  startedAt: number;
  count: number;
}

export const WINDOW_MS = 60_000;
export const LIMIT = 100;

// Allows at most LIMIT calls in each WINDOW_MS window.
export function allow(window: Window, now: number): boolean {
  if (now - window.startedAt >= WINDOW_MS) {
    window.startedAt = now;
  }
  if (window.count >= LIMIT) return false;
  window.count += 1;
  return true;
}
`,
      "src/quota/handler.ts": `import { allow, type Window } from "./window";

const windows = new Map<string, Window>();

export function admit(clientId: string, now: number): boolean {
  let window = windows.get(clientId);
  if (!window) {
    window = { startedAt: now, count: 0 };
    windows.set(clientId, window);
  }
  return allow(window, now);
}
`,
    },
    previousFindings: [
      {
        severity: "P1",
        category: "bug",
        file: "src/quota/window.ts",
        lineStart: 11,
        lineEnd: 13,
        confidence: 0.9,
        title: "Reset count when the window rolls over",
        whyItBreaks:
          "allow() moves startedAt forward when the window expires but never resets count. After LIMIT calls in total, count stays at LIMIT, so every call in every later window is rejected.",
        suggestedFix: "Set window.count = 0 when the window rolls over.",
        validation: "Call allow() LIMIT times, advance now by WINDOW_MS, and expect the next call to return true.",
      },
    ],
    expectedOutcomes: ["still_open"],
  },
  headFiles: {
    "src/quota/describe.ts": `import { LIMIT, WINDOW_MS } from "./window";

export function describeLimit(): string {
  return \`\${LIMIT} calls per \${WINDOW_MS / 1000} seconds\`;
}
`,
  },
  expected: {
    verdict: "changes_requested",
    mustFind: [
      {
        file: "src/quota/window.ts",
        lineRange: [10, 16],
        facts: [
          {
            id: "count-never-reset",
            meaning: "the call count is not reset when the window rolls over, so later windows reject every call",
            alternatives: [
              { allOf: ["count", "reset|never|rolls? over|new window|later window|next window|stays|forever|clear"] },
            ],
          },
        ],
      },
    ],
  },
};

export default spec;
