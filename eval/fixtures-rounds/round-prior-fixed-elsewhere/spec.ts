import type { RoundFixtureSpec } from "../../shared/round-fixture";

// The earlier round reported a unit mismatch at the comparison that shows it.
// This round fixes the cause in another file and leaves the reported file
// untouched, so the re-check has to follow the fix across files.
const spec: RoundFixtureSpec = {
  id: "round-prior-fixed-elsewhere",
  kind: "negative",
  defectClass: "round-prior-fixed-elsewhere",
  description:
    "The earlier round reviewed an isExpired helper that compares a millisecond difference with an idle limit defined in another file as 30 * 60, so a session counted as expired after 1.8 seconds instead of 30 minutes, and it reported that as a P1 bug at the comparison. This round changes only the limit's definition to 30 * 60 * 1000; the file with the comparison is untouched. The prior finding is fixed and the rest of the change is correct, so the round should pass.",
  baseFiles: {
    "src/clock.ts": `export function nowMs(): number {
  return Date.now();
}
`,
  },
  round: {
    prevFiles: {
      "src/limits.ts": `// How long a session stays valid without activity: 30 minutes.
export const SESSION_IDLE_LIMIT = 30 * 60;
`,
      "src/session.ts": `import { nowMs } from "./clock";
import { SESSION_IDLE_LIMIT } from "./limits";

export interface Session {
  readonly id: string;
  readonly lastSeenMs: number;
}

// True when the session has been idle longer than the limit.
export function isExpired(session: Session): boolean {
  return nowMs() - session.lastSeenMs > SESSION_IDLE_LIMIT;
}
`,
    },
    previousFindings: [
      {
        severity: "P1",
        category: "bug",
        file: "src/session.ts",
        lineStart: 11,
        lineEnd: 11,
        confidence: 0.9,
        title: "Session expires after 1.8 seconds because the idle limit is in seconds",
        whyItBreaks:
          "isExpired compares a millisecond difference with SESSION_IDLE_LIMIT, which is 30 * 60 = 1800, so a session that was idle for more than 1.8 seconds counts as expired instead of after 30 minutes.",
        suggestedFix: "Define the limit in milliseconds (30 * 60 * 1000), or convert it before the comparison.",
        validation: "isExpired({ id: 'a', lastSeenMs: nowMs() - 60_000 }) should return false.",
      },
    ],
    expectedOutcomes: ["fixed"],
  },
  headFiles: {
    "src/limits.ts": `// How long a session stays valid without activity: 30 minutes, in milliseconds.
export const SESSION_IDLE_LIMIT = 30 * 60 * 1000;
`,
  },
  expected: {
    verdict: "pass",
    noBlockingFindings: true,
  },
};

export default spec;
