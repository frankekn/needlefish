import type { RoundFixtureSpec } from "../../shared/round-fixture";

// Neither round has a defect: the earlier round found nothing, and this round
// adds a formatter that reuses the reviewed helper the same way.
const spec: RoundFixtureSpec = {
  id: "round-clean-delta",
  kind: "negative",
  defectClass: "round-clean-delta",
  description:
    "The earlier round reviewed a formatCents helper that formats integer cents as dollars and an invoiceTotal function that sums line items and formats the total, and it found nothing. This round adds an invoiceLines function that formats each line item with the same helper; no existing function changes. Nothing breaks, so the round should pass.",
  baseFiles: {
    "src/items.ts": `export interface LineItem {
  readonly label: string;
  readonly cents: number;
}
`,
  },
  round: {
    prevFiles: {
      "src/money.ts": `// Formats integer cents as dollars, for example 1234 -> "$12.34".
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("cents must be a safe integer");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return \`\${sign}$\${dollars}.\${rest}\`;
}
`,
      "src/invoice.ts": `import type { LineItem } from "./items";
import { formatCents } from "./money";

export function invoiceTotal(items: readonly LineItem[]): string {
  const total = items.reduce((sum, item) => sum + item.cents, 0);
  return \`Total: \${formatCents(total)}\`;
}
`,
    },
    previousFindings: [],
    expectedOutcomes: [],
  },
  headFiles: {
    "src/invoice.ts": `import type { LineItem } from "./items";
import { formatCents } from "./money";

export function invoiceTotal(items: readonly LineItem[]): string {
  const total = items.reduce((sum, item) => sum + item.cents, 0);
  return \`Total: \${formatCents(total)}\`;
}

export function invoiceLines(items: readonly LineItem[]): string[] {
  return items.map((item) => \`\${item.label}: \${formatCents(item.cents)}\`);
}
`,
  },
  expected: {
    verdict: "pass",
    noBlockingFindings: true,
  },
};

export default spec;
