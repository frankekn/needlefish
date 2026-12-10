import type { RoundFixtureSpec } from "../../shared/round-fixture";

// HOLDOUT: sealed at authoring time (2026-12-10), after the delta-round
// implementation and prompts/verify.md were final. Never used while iterating
// on prompt wording; only run at final gates. See eval/RESULTS.md.
//
// The earlier round reported a defect that was never there: the guard it asked
// for already existed. This round only adds an unrelated helper. The re-check
// must refute the claim instead of carrying it, and the round must pass.
const spec: RoundFixtureSpec = {
  id: "round-holdout-prior-wrong-claim",
  kind: "negative",
  holdout: true,
  defectClass: "round-prior-wrong-claim",
  description:
    "The earlier round reviewed an average function that returns 0 for an empty list before it divides, and it wrongly reported as a P2 bug that an empty list divides by zero. This round only adds an unrelated number-label helper in a new file. The reported failure cannot occur at head and no change fixed it, so the re-check must mark the prior finding not reproduced and the round must pass with no blocking finding.",
  baseFiles: {
    "src/config.ts": `export const DEFAULT_LOCALE = "en";
`,
  },
  round: {
    prevFiles: {
      "src/stats/average.ts": `// Returns the mean of the values, or 0 for an empty list.
export function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}
`,
      "src/stats/summary.ts": `import { average } from "./average";

export function summarize(values: readonly number[]): string {
  return \`n=\${values.length} mean=\${average(values).toFixed(2)}\`;
}
`,
    },
    previousFindings: [
      {
        severity: "P2",
        category: "bug",
        file: "src/stats/average.ts",
        lineStart: 6,
        lineEnd: 6,
        confidence: 0.8,
        title: "Guard average against an empty list before dividing",
        whyItBreaks:
          "average divides sum by values.length, so an empty list divides by zero and returns NaN to callers such as summarize.",
        suggestedFix: "Return 0 when values is empty.",
        validation: "average([]) should return 0.",
      },
    ],
    expectedOutcomes: ["not_reproduced"],
  },
  headFiles: {
    "src/stats/labels.ts": `import { DEFAULT_LOCALE } from "../config";

export function countLabel(count: number): string {
  return new Intl.NumberFormat(DEFAULT_LOCALE).format(count);
}
`,
  },
  expected: {
    verdict: "pass",
    noBlockingFindings: true,
  },
};

export default spec;
