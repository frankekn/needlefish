import type { RoundFixtureSpec } from "../../shared/round-fixture";

// The earlier round reported a missing cap. This round adds exactly that cap,
// so the prior is fixed and nothing else is wrong.
const spec: RoundFixtureSpec = {
  id: "round-prior-fixed",
  kind: "negative",
  defectClass: "round-prior-fixed",
  description:
    "The earlier round reviewed a retryDelay helper that promises a delay never above maxDelayMs but returns baseDelayMs * 2 ** attempt with no cap, and it reported that as a P2 bug. This round changes only that return to cap the delay with Math.min(maxDelayMs, ...). The prior finding is fixed and the rest of the change is correct, so the round should pass.",
  baseFiles: {
    "src/sleep.ts": `export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
`,
  },
  round: {
    prevFiles: {
      "src/backoff.ts": `export interface BackoffOptions {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

// Delay before retry number attempt (0-based), never above maxDelayMs.
export function retryDelay(attempt: number, options: BackoffOptions): number {
  return options.baseDelayMs * 2 ** attempt;
}
`,
      "src/retry.ts": `import { retryDelay, type BackoffOptions } from "./backoff";
import { sleep } from "./sleep";

// Runs task up to attempts times, waiting retryDelay between tries, and
// rethrows the last error when every try fails.
export async function withRetry<T>(
  task: () => Promise<T>,
  attempts: number,
  options: BackoffOptions,
): Promise<T> {
  if (!Number.isInteger(attempts) || attempts < 1) {
    throw new RangeError("attempts must be a positive integer");
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt + 1 >= attempts) throw error;
      await sleep(retryDelay(attempt, options));
    }
  }
}
`,
    },
    previousFindings: [
      {
        severity: "P2",
        category: "bug",
        file: "src/backoff.ts",
        lineStart: 8,
        lineEnd: 8,
        confidence: 0.85,
        title: "Retry delay grows past maxDelayMs because it is never capped",
        whyItBreaks:
          "retryDelay promises a delay never above maxDelayMs, but it returns baseDelayMs * 2 ** attempt with no cap, so later retries in withRetry sleep far longer than the configured maximum.",
        suggestedFix: "Return Math.min(options.maxDelayMs, options.baseDelayMs * 2 ** attempt).",
        validation: "retryDelay(10, { baseDelayMs: 100, maxDelayMs: 1000 }) should return 1000.",
      },
    ],
    expectedOutcomes: ["fixed"],
  },
  headFiles: {
    "src/backoff.ts": `export interface BackoffOptions {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

// Delay before retry number attempt (0-based), never above maxDelayMs.
export function retryDelay(attempt: number, options: BackoffOptions): number {
  return Math.min(options.maxDelayMs, options.baseDelayMs * 2 ** attempt);
}
`,
  },
  expected: {
    verdict: "pass",
    noBlockingFindings: true,
  },
};

export default spec;
