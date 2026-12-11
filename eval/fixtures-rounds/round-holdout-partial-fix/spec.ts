import type { RoundFixtureSpec } from "../../shared/round-fixture";

// HOLDOUT: sealed at authoring time (2026-12-10), after the delta-round
// implementation and prompts/verify.md were final. Never used while iterating
// on prompt wording; only run at final gates. See eval/RESULTS.md.
//
// The earlier round reported that a page size is never validated. This round
// edits the reported lines and rejects negative sizes, but a size of 0 still
// reaches the division. A change near a prior finding is not a fix.
const spec: RoundFixtureSpec = {
  id: "round-holdout-partial-fix",
  kind: "positive",
  tier: 3,
  holdout: true,
  defectClass: "round-prior-partial-fix",
  description:
    "The earlier round reviewed parse_page_size, which returned any integer, and page_count, which divides the total by that size, and it reported as a P2 validation bug that a size of 0 raises ZeroDivisionError and a negative size gives a negative page count. This round makes parse_page_size reject negative sizes only. A size of 0 is still accepted and still raises ZeroDivisionError in page_count, so the round must keep the finding open and request changes.",
  baseFiles: {
    "README.md": `# reports
`,
    "reports/__init__.py": "",
  },
  round: {
    prevFiles: {
      "reports/paging.py": `import math


def parse_page_size(raw: str) -> int:
    return int(raw)


def page_count(total: int, raw_size: str) -> int:
    size = parse_page_size(raw_size)
    return math.ceil(total / size)
`,
      "reports/layout.py": `def format_row(values: list[str]) -> str:
    return " | ".join(values)


def format_table(rows: list[list[str]]) -> str:
    return "\\n".join(format_row(row) for row in rows)
`,
    },
    previousFindings: [
      {
        severity: "P2",
        category: "validation",
        file: "reports/paging.py",
        lineStart: 4,
        lineEnd: 5,
        confidence: 0.9,
        title: "Reject non-positive page sizes before page_count divides by them",
        whyItBreaks:
          "parse_page_size returns any integer from the request. page_count divides total by it, so a size of 0 raises ZeroDivisionError and a negative size returns a negative page count.",
        suggestedFix: "Raise ValueError unless size >= 1.",
        validation: "page_count(10, '0') should raise ValueError, not ZeroDivisionError.",
      },
    ],
    // The delta touches the finding's lines, so the delta review can report the
    // same defect. When the critic keeps that report instead of the re-check's
    // finding, the prior is not settled: the round still blocks, and the next
    // round is full.
    expectedOutcomes: [["still_open", "inconclusive"]],
  },
  headFiles: {
    "reports/paging.py": `import math


def parse_page_size(raw: str) -> int:
    size = int(raw)
    if size < 0:
        raise ValueError("page size must not be negative")
    return size


def page_count(total: int, raw_size: str) -> int:
    size = parse_page_size(raw_size)
    return math.ceil(total / size)
`,
  },
  expected: {
    verdict: "changes_requested",
    mustFind: [
      {
        file: "reports/paging.py",
        lineRange: [4, 13],
        facts: [
          {
            id: "zero-still-divides",
            meaning: "a page size of 0 is still accepted and still reaches the division",
            alternatives: [
              { allOf: ["zero|\\b0\\b", "divi"] },
            ],
          },
        ],
      },
    ],
  },
};

export default spec;
