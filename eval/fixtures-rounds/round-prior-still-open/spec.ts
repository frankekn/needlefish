import type { RoundFixtureSpec } from "../../shared/round-fixture";

// The earlier round reported a real pagination bug. This round touches only an
// unrelated label, so the bug is still there and must stay open.
const spec: RoundFixtureSpec = {
  id: "round-prior-still-open",
  kind: "positive",
  tier: 1,
  defectClass: "round-prior-still-open",
  description:
    "The earlier round reviewed a paginate helper that documents page as 1-based but computes the start offset as page * size, so page 1 skips the first page of items, and it reported that as a P1 bug. This round changes only the page label text in another file. The offset bug is unchanged at head, so the round must keep the finding open and request changes.",
  baseFiles: {
    "src/names.ts": `export const DEFAULT_PAGE_SIZE = 10;
`,
  },
  round: {
    prevFiles: {
      "src/paginate.ts": `export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly totalPages: number;
}

// page is 1-based: page 1 is the first page.
export function paginate<T>(items: readonly T[], page: number, size: number): Page<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const start = page * size;
  return { items: items.slice(start, start + size), page, totalPages };
}
`,
      "src/labels.ts": `export function pageLabel(page: number, totalPages: number): string {
  return \`Page \${page} of \${totalPages}\`;
}
`,
      "src/list.ts": `import { DEFAULT_PAGE_SIZE } from "./names";
import { pageLabel } from "./labels";
import { paginate } from "./paginate";

export function renderList(names: readonly string[], page: number): string {
  const result = paginate(names, page, DEFAULT_PAGE_SIZE);
  return [pageLabel(result.page, result.totalPages), ...result.items].join("\\n");
}
`,
    },
    previousFindings: [
      {
        severity: "P1",
        category: "bug",
        file: "src/paginate.ts",
        lineStart: 10,
        lineEnd: 10,
        confidence: 0.9,
        title: "Page 1 skips the first page because the offset ignores 1-based pages",
        whyItBreaks:
          "paginate documents page as 1-based, but start = page * size, so page 1 starts at index size: the first size items are never shown and the last page comes back empty.",
        suggestedFix: "Compute the offset as (page - 1) * size.",
        validation: "paginate([1, 2, 3], 1, 2).items should be [1, 2].",
      },
    ],
    expectedOutcomes: ["still_open"],
  },
  headFiles: {
    "src/labels.ts": `// Shown above each page of a list.
export function pageLabel(page: number, totalPages: number): string {
  return \`Page \${page} / \${totalPages}\`;
}
`,
  },
  expected: {
    verdict: "changes_requested",
    mustFind: [
      {
        file: "src/paginate.ts",
        lineRange: [8, 11],
        facts: [
          {
            id: "offset-skips-first-page",
            meaning: "the start offset ignores 1-based pages, so page 1 skips the first items",
            alternatives: [
              { allOf: ["page", "skip|offset|start|first|1-based|one-based|page - 1|index"] },
            ],
          },
        ],
      },
    ],
  },
};

export default spec;
