import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { reviewDeltaRound } from "./review";
import { parseVerification, type DeltaDiff, type PriorFinding } from "./delta-round";
import { commitAll, headSha, initRepo } from "../shared/codex-runner-test-fixtures";
import type { Bundle, Finding, ResidualRisk } from "../shared/schema";

// Each pass gets its own canned answer: an object is the JSON the stub
// returns, "fail" exits 1, and "hang" never answers.
type Pass = "review" | "verify" | "critic" | "map" | "deep";
type Plan = Partial<Record<Pass, unknown>>;

const PAGE_LINES = 30;
const PR_ONLY = "+pr-only-line";
const DELTA_ONLY = "+delta-only-line";

function finding(overrides: Partial<Finding> = {}): Finding {
	return {
		severity: "P1",
		title: "Off-by-one drops the first page",
		category: "bug",
		file: "src/page.ts",
		lineStart: 10,
		lineEnd: 10,
		confidence: 0.9,
		whyItBreaks: "Page 1 starts at offset size, so the first page is skipped.",
		suggestedFix: "Use (page - 1) * size.",
		validation: "pnpm test",
		...overrides,
	};
}

function prior(f: Finding = finding()): PriorFinding {
	return {
		severity: f.severity,
		category: f.category,
		file: f.file,
		lineStart: f.lineStart,
		lineEnd: f.lineEnd,
		title: f.title.toLowerCase().slice(0, 60),
		whyItBreaks: f.whyItBreaks,
	};
}

function reviewOut(findings: readonly Finding[] = [], residual_risks: readonly ResidualRisk[] = []): unknown {
	return { summary: "reviewed", findings, checked: ["read the change"], residual_risks };
}

function verifyOut(dispositions: unknown, residual_risks: readonly ResidualRisk[] = []): unknown {
	return { summary: "re-checked", dispositions, checked: ["re-read the code at HEAD"], residual_risks };
}

const UNSETTLED = /^Prior P1 finding "off-by-one drops the first page" \(src\/page\.ts:10\) was not settled by this round: (.+)\. Confirm it by hand before merging\.$/;

function unsettledReasons(risks: readonly ResidualRisk[]): string[] {
	return risks.flatMap((risk) => {
		const m = UNSETTLED.exec(risk.text);
		return m && risk.blocks ? [m[1]] : [];
	});
}

function setup(t: TestContext, plan: Plan, delta: Partial<DeltaDiff> = {}, prOverrides: Partial<Bundle> = {}) {
	const tmp = mkdtempSync(path.join(os.tmpdir(), "needlefish-delta-round-test-"));
	const repo = initRepo(tmp);
	const mergeBase = headSha(repo);
	writeFileSync(path.join(repo, "a.ts"), "export const a = 1;\n");
	// The file the priors are in. A re-check answer is admitted only when it cites a line that exists at head.
	mkdirSync(path.join(repo, "src"));
	writeFileSync(path.join(repo, "src", "page.ts"), "// page\n".repeat(PAGE_LINES));
	commitAll(repo, "earlier pull request commit");
	const prevHead = headSha(repo);
	writeFileSync(path.join(repo, "b.ts"), "export const b = 2;\n");
	commitAll(repo, "delta commit");
	const head = headSha(repo);
	const planFile = path.join(tmp, "plan.json");
	const log = path.join(tmp, "prompts.jsonl");
	writeFileSync(planFile, JSON.stringify(plan));
	const bin = path.join(tmp, "codex-bin.js");
	writeFileSync(
		bin,
		[
			"#!/usr/bin/env node",
			"const fs = require('node:fs');",
			"let input = '';",
			"process.stdin.setEncoding('utf8');",
			"process.stdin.on('data', (chunk) => { input += chunk; });",
			"process.stdin.on('end', () => {",
			"  const out = process.argv[process.argv.indexOf('--output-last-message') + 1];",
			"  const pass = input.includes('re-checking findings that an earlier review round') ? 'verify'",
			"    : input.includes('review-MAP pass') ? 'map'",
			"    : input.includes('doing a DEEP review') ? 'deep'",
			"    : input.includes('adversarial critic') ? 'critic'",
			"    : input.includes('strict local PR review agent') ? 'review' : 'other';",
			"  fs.appendFileSync(" + JSON.stringify(log) + ", JSON.stringify({ pass, input }) + '\\n');",
			"  const answer = JSON.parse(fs.readFileSync(" + JSON.stringify(planFile) + ", 'utf8'))[pass];",
			"  if (answer === 'hang') { setTimeout(() => {}, 60000); return; }",
			"  if (answer === undefined || answer === 'fail') { process.stderr.write('stub failure'); process.exit(1); }",
			"  fs.writeFileSync(out, JSON.stringify(answer));",
			"});",
		].join("\n"),
	);
	chmodSync(bin, 0o755);
	const previous = {
		CODEX_BIN: process.env.CODEX_BIN,
		CODEX_RETRY_MS: process.env.CODEX_RETRY_MS,
		NEEDLEFISH_NO_FAST_PATH: process.env.NEEDLEFISH_NO_FAST_PATH,
	};
	t.after(() => {
		for (const [name, value] of Object.entries(previous)) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
		rmSync(tmp, { recursive: true, force: true });
	});
	process.env.CODEX_BIN = bin;
	process.env.CODEX_RETRY_MS = "1";
	delete process.env.NEEDLEFISH_NO_FAST_PATH;
	const pr: Bundle = {
		repoPath: repo,
		baseSha: mergeBase,
		headSha: head,
		patch: "diff --git a/a.ts b/a.ts\n" + PR_ONLY + "\n" + DELTA_ONLY + "\n",
		patchStat: " a.ts | 1 +\n b.ts | 1 +",
		changedFiles: [
			{ path: "a.ts", surface: "source" },
			{ path: "b.ts", surface: "source" },
			{ path: "src/page.ts", surface: "source" },
		],
		agentsMd: "(no AGENTS.md in this repo)",
		prMeta: { number: 7, title: "PR", body: null, comments: [], reviews: [], checks: [] },
		deep: false,
		focus: null,
		...prOverrides,
	};
	const roundDelta: DeltaDiff = {
		prevHead,
		patch: "diff --git a/b.ts b/b.ts\n" + DELTA_ONLY + "\n",
		patchStat: " b.ts | 1 +",
		changedFiles: [{ path: "b.ts", surface: "source" }],
		...delta,
	};
	const prompts = (pass: Pass): string[] =>
		existsSync(log)
			? readFileSync(log, "utf8")
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line) as { pass: string; input: string })
					.filter((entry) => entry.pass === pass)
					.map((entry) => entry.input)
			: [];
	const run = (priors: readonly PriorFinding[], timeoutMs = 5000) =>
		reviewDeltaRound(pr, { delta: roundDelta, priors }, { runner: "codex", timeoutMs });
	return { mergeBase, prevHead, head, prompts, run };
}

test("a delta round reviews only the delta with round context and re-checks priors as data in their own pass", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" }]),
		critic: reviewOut(),
	});

	const { result, outcomes } = await s.run([prior()]);

	const [reviewPrompt] = s.prompts("review");
	assert.ok(reviewPrompt.includes(DELTA_ONLY));
	assert.ok(!reviewPrompt.includes(PR_ONLY), "the review pass sees only the changes since the previous head");
	assert.ok(reviewPrompt.includes('"kind": "follow_up"'));
	assert.ok(reviewPrompt.includes('"previousHead": "' + s.prevHead + '"'));
	assert.ok(reviewPrompt.includes('"mergeBase": "' + s.mergeBase + '"'));
	assert.ok(reviewPrompt.includes("including code this pull request added between mergeBase and previousHead"));
	assert.ok(!reviewPrompt.includes("off-by-one drops the first page"), "priors go only to the re-check pass");
	const verifyPrompts = s.prompts("verify");
	assert.equal(verifyPrompts.length, 1);
	assert.ok(verifyPrompts[0].includes(JSON.stringify("off-by-one drops the first page")));
	assert.ok(verifyPrompts[0].includes("PREVIOUS_HEAD " + s.prevHead));
	assert.ok(verifyPrompts[0].includes("HEAD " + s.head));
	assert.ok(verifyPrompts[0].includes("MERGE_BASE " + s.mergeBase));
	assert.equal(result.baseSha, s.mergeBase);
	assert.equal(result.verdict, "pass");
	assert.deepEqual(outcomes, [{ status: "fixed" }]);
});

test("a delta round with no priors makes no re-check call", async (t) => {
	const s = setup(t, { review: reviewOut(), critic: reviewOut() });

	const { result, outcomes } = await s.run([]);

	assert.equal(s.prompts("verify").length, 0);
	assert.equal(s.prompts("review").length, 1);
	assert.equal(result.verdict, "pass");
	assert.deepEqual(outcomes, []);
});

const DOCS_DELTA: Partial<DeltaDiff> = {
	patch: "diff --git a/docs/guide.md b/docs/guide.md\n+a docs line\n",
	patchStat: " docs/guide.md | 1 +",
	changedFiles: [{ path: "docs/guide.md", surface: "docs" }],
};

test("a docs-only delta in a docs-only pull request still re-checks prior findings instead of taking the docs fast path", async (t) => {
	const s = setup(t, { review: reviewOut(), verify: "fail", critic: reviewOut() }, DOCS_DELTA, {
		changedFiles: [{ path: "docs/guide.md", surface: "docs" }, { path: "docs/intro.md", surface: "docs" }],
	});

	const { result } = await s.run([prior()]);

	assert.ok(s.prompts("verify").length > 0);
	assert.equal(result.verdict, "needs_human");
	assert.equal(unsettledReasons(result.residualRisks).length, 1);
});

test("a docs-only delta in a pull request that also changes code is still reviewed", async (t) => {
	const s = setup(t, { review: reviewOut([finding({ file: "docs/guide.md", lineStart: 1, lineEnd: 1 })]), critic: reviewOut([finding({ file: "docs/guide.md", lineStart: 1, lineEnd: 1 })]) }, DOCS_DELTA);

	const { result } = await s.run([]);

	assert.equal(s.prompts("review").length, 1, "a full round reviews these docs, so the delta round does too");
	assert.equal(result.verdict, "changes_requested");
});

test("a docs-only delta in a docs-only pull request keeps the docs fast path, whatever the large-path thresholds say", async (t) => {
	const previous = process.env.NEEDLEFISH_LARGE_FILE_COUNT;
	t.after(() => {
		if (previous === undefined) delete process.env.NEEDLEFISH_LARGE_FILE_COUNT;
		else process.env.NEEDLEFISH_LARGE_FILE_COUNT = previous;
	});
	process.env.NEEDLEFISH_LARGE_FILE_COUNT = "not a number";
	const s = setup(t, {}, DOCS_DELTA, { changedFiles: [{ path: "docs/guide.md", surface: "docs" }, { path: "docs/intro.md", surface: "docs" }] });

	const { result } = await s.run([]);

	assert.equal(s.prompts("review").length + s.prompts("verify").length, 0);
	assert.equal(result.verdict, "pass");
});

// --- §6.4 fail-closed paths: an unsettled P0-P2 prior never yields pass ---

const MAP_ONE_SURFACE = { summary: "one surface", hotspots: [{ name: "b", files: ["b.ts"], why: "changed", risk: "low", edges: [] }] };

test("a large delta round carries the round context into the map and deep passes and can pass", async (t) => {
	const s = setup(t, {
		map: MAP_ONE_SURFACE,
		deep: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" }]),
		critic: reviewOut(),
	}, {}, { deep: true });

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(s.prompts("review").length, 0, "the large path runs map and deep, not the one-pass review");
	assert.ok(s.prompts("map")[0].includes('"kind": "follow_up"'));
	assert.ok(s.prompts("deep")[0].includes('"kind": "follow_up"'));
	assert.equal(s.prompts("verify").length, 1);
	assert.equal(result.verdict, "pass");
	assert.deepEqual(outcomes, [{ status: "fixed" }]);
});

test("a large delta round whose re-check fails keeps the round from passing", async (t) => {
	const s = setup(t, { map: MAP_ONE_SURFACE, deep: reviewOut(), verify: "fail", critic: reviewOut() }, {}, { deep: true });

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "needs_human");
	assert.match(unsettledReasons(result.residualRisks)[0] ?? "", /^the re-check failed/);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
});

test("a failed re-check call keeps the round from passing and names the prior", async (t) => {
	const s = setup(t, { review: reviewOut(), verify: "fail", critic: reviewOut() });

	const { result, outcomes } = await s.run([prior(), prior(finding({ severity: "P3", title: "Minor naming", lineStart: 30, lineEnd: 30 }))]);

	assert.equal(result.verdict, "needs_human");
	const reasons = unsettledReasons(result.residualRisks);
	assert.equal(reasons.length, 1);
	assert.match(reasons[0], /^the re-check failed/);
	assert.ok(!result.residualRisks.some((risk) => risk.text.includes("minor naming")), "an unsettled P3 prior does not block");
	assert.deepEqual(outcomes, [{ status: "inconclusive" }, { status: "inconclusive" }]);
});

test("a timed-out re-check call keeps the round from passing", async (t) => {
	const s = setup(t, { review: reviewOut(), verify: "hang", critic: reviewOut() });

	const { result, outcomes } = await s.run([prior()], 800);

	assert.equal(result.verdict, "needs_human");
	assert.match(unsettledReasons(result.residualRisks)[0] ?? "", /^the re-check failed/);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
});

test("a missing disposition keeps the round from passing", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 3, disposition: "fixed", evidence: "an index no prior has" }]),
		critic: reviewOut(),
	});

	const { result } = await s.run([prior()]);

	assert.equal(result.verdict, "needs_human");
	assert.deepEqual(unsettledReasons(result.residualRisks), ["the re-check returned no disposition for it"]);
});

for (const [name, dispositions, reason] of [
	["an unknown disposition", [{ index: 0, disposition: "maybe", evidence: "unsure" }], /^the re-check returned an unrecognized disposition$/],
	["fixed without evidence", [{ index: 0, disposition: "fixed" }], /^the re-check returned fixed without evidence$/],
	["blank evidence", [{ index: 0, disposition: "not_reproduced", evidence: "  " }], /^the re-check returned not_reproduced without evidence$/],
	[
		"two dispositions for one prior",
		[
			{ index: 0, disposition: "fixed", evidence: "src/page.ts:10" },
			{ index: 0, disposition: "not_reproduced", evidence: "src/page.ts:10" },
		],
		/^the re-check returned more than one disposition$/,
	],
	["dispositions that are not a list", "not an array", /^the re-check failed \(.*dispositions missing or not an array/],
] as const) {
	test("a malformed re-check (" + name + ") keeps the round from passing", async (t) => {
		const s = setup(t, { review: reviewOut(), verify: verifyOut(dispositions), critic: reviewOut() });

		const { result } = await s.run([prior()]);

		assert.equal(result.verdict, "needs_human");
		const reasons = unsettledReasons(result.residualRisks);
		assert.equal(reasons.length, 1);
		assert.match(reasons[0], reason);
	});
}

// Issue #324: any non-empty evidence used to clear a prior. The answer must
// cite a line that exists at head, looked up in the repository's git objects.
const UNCITED = /^the re-check returned (fixed|not_reproduced) with evidence that cites no file:line that exists at this head$/;

for (const [name, disposition, evidence] of [
	["names no line", "fixed", "fixed"],
	["names no line", "not_reproduced", "the claim was wrong"],
	["cites a file that is not at head", "fixed", "missing.ts:99999"],
	["cites a line past the end of the file", "fixed", `src/page.ts:${PAGE_LINES + 1} now uses (page - 1) * size`],
] as const) {
	test(`a re-check that returns ${disposition} with evidence that ${name} keeps the round from passing`, async (t) => {
		const s = setup(t, { review: reviewOut(), verify: verifyOut([{ index: 0, disposition, evidence }]), critic: reviewOut() });

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "needs_human");
		const reasons = unsettledReasons(result.residualRisks);
		assert.equal(reasons.length, 1);
		assert.equal(UNCITED.exec(reasons[0])?.[1], disposition);
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	});
}

test("a re-check that cites a file added since the previous head clears the prior", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "fixed", evidence: "b.ts:1 now clamps the offset before src/page.ts reads it" }]),
		critic: reviewOut(),
	});

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "pass");
	assert.deepEqual(outcomes, [{ status: "fixed" }]);
});

// The forms a cite is read in, against a fixed set of files.
const LINES: Readonly<Record<string, number>> = { "src/page.ts": PAGE_LINES, "app/(shop)/[id]/page.tsx": 5, "[id].ts": 1 };
const clears = (evidence: string): boolean =>
	parseVerification(
		verifyOut([{ index: 0, disposition: "fixed", evidence }]),
		[prior()],
		(file) => (Object.hasOwn(LINES, file) ? LINES[file] : null),
	).dispositions.get(0)?.status === "fixed";

test("a cleared prior's evidence is read as path:line, as written or without wrapping marks", () => {
	for (const evidence of [
		"src/page.ts:10 now uses (page - 1) * size",
		`src/page.ts:${PAGE_LINES}`,
		"The fix is at `src/page.ts:10`.",
		"`src/page.ts`:10",
		"(src/page.ts:10)",
		"**src/page.ts:10**",
		'"src/page.ts:10",',
		"[src/page.ts:10](src/page.ts)",
		"src/page.ts:10:5",
		"src/page.ts:10-12",
		"missing.ts:3 moved to src/page.ts:10",
		"`app/(shop)/[id]/page.tsx:5`",
		"[id].ts:1",
	]) {
		assert.equal(clears(evidence), true, evidence);
	}
	for (const evidence of [
		"src/page.ts",
		"src/page.ts line 10",
		"src/page.ts#L10",
		"src/page.ts: 10",
		"src/page.ts:0",
		`src/page.ts:${PAGE_LINES + 1}`,
		"src/page.ts:99999999999999999999999",
		"src/page.ts:-3",
		"SRC/page.ts:10",
		"./src/page.ts:10",
		"b/src/page.ts:10",
		"src:10",
		":10",
		"at 12:30 the limit changed",
	]) {
		assert.equal(clears(evidence), false, evidence);
	}
});

// The answer is model output. A pattern that rescans a run of wrapping marks
// from every position takes minutes on these inputs.
test("a long run of wrapping marks in an answer is read in linear time", () => {
	const marks = "`".repeat(200_000);
	const start = performance.now();

	assert.equal(clears(`x${marks}y:1`), false);
	assert.equal(clears(`${marks}src/page.ts:10${marks}`), true);

	assert.ok(performance.now() - start < 5_000);
});

test("a path is looked up once for the whole re-check answer", () => {
	const asked: string[] = [];

	parseVerification(
		verifyOut([
			{ index: 0, disposition: "fixed", evidence: "src/page.ts:99 `src/page.ts:98` `src/page.ts:97` empty.ts:1 gone.ts:1" },
			{ index: 1, disposition: "not_reproduced", evidence: "src/page.ts:96 empty.ts:2 gone.ts:2" },
		]),
		[prior(), prior(finding({ title: "Empty list crashes", lineStart: 30, lineEnd: 30 }))],
		(file) => {
			asked.push(file);
			return file === "src/page.ts" ? PAGE_LINES : file === "empty.ts" ? 0 : null;
		},
	);

	// A file with lines, an empty file, and two paths that are not files: each asked once.
	assert.deepEqual(asked.sort(), ["`src/page.ts", "empty.ts", "gone.ts", "src/page.ts"]);
});

test("only the first 20 path:line runs of an answer are looked up", () => {
	const noise = (count: number): string => Array.from({ length: count }, (_, i) => `gone${i}.ts:1`).join(" ");

	assert.equal(clears(`${noise(19)} src/page.ts:10`), true);
	assert.equal(clears(`${noise(20)} src/page.ts:10`), false);
});

for (const [name, reEmitted] of [
	["no finding", undefined],
	["a finding without a line", { ...finding(), lineStart: 0 }],
	["a finding without a reason", { ...finding(), whyItBreaks: "" }],
	// normalizeFinding would coerce these to the file "[object Object]" and line 1.
	["a finding whose file is not text", { ...finding({ severity: "P3" }), file: {} }],
	["a finding whose line is not a number", { ...finding({ severity: "P3" }), lineStart: true, lineEnd: true }],
	["a finding whose severity is not text", { ...finding(), severity: ["P1"] }],
	["a finding whose confidence is not a number", { ...finding(), confidence: true }],
	["a finding whose validation is not text", { ...finding(), validation: { step: 1 } }],
	["a finding on a fractional line", { ...finding(), lineStart: 10.5, lineEnd: 11 }],
	// Raised to the prior's P1, it fails the confidence every blocking finding needs.
	["a lower-severity finding the re-check is unsure of", finding({ severity: "P3", confidence: 0.4 })],
] as const) {
	test("still_present with " + name + " keeps the round from passing", async (t) => {
		const s = setup(t, {
			review: reviewOut(),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: reEmitted }]),
			critic: reviewOut(),
		});

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "needs_human");
		assert.match(unsettledReasons(result.residualRisks)[0] ?? "", /^the re-check returned still_present without an admissible finding/);
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	});
}

for (const [name, severity, verdict] of [
	["lesser", "P3", "needs_human"],
	["more severe", "P0", "changes_requested"],
] as const) {
	test("a re-emitted prior the critic drops is not settled, and a " + name + " neighbor does not stand in", async (t) => {
		const neighbor = finding({ severity, title: "Negative page reads before the buffer", lineStart: 11, lineEnd: 11, whyItBreaks: "A negative page gives a negative offset." });
		const s = setup(t, {
			review: reviewOut([neighbor]),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() }]),
			critic: reviewOut([neighbor]),
		});

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, verdict);
		assert.deepEqual(result.findings.map((f) => f.title), [neighbor.title], "the neighbor is reported as its own finding");
		assert.deepEqual(unsettledReasons(result.residualRisks), [
			"the re-check confirmed it at this head, but the critic did not keep the re-emitted finding",
		]);
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	});
}

// --- linking and pass ---

test("a still-present prior and a second defect at the same place are both reported, and the prior stays itself", async (t) => {
	const neighbor = finding({ severity: "P0", title: "Negative page reads before the buffer", lineStart: 11, lineEnd: 11, whyItBreaks: "A negative page gives a negative offset." });
	const s = setup(t, {
		review: reviewOut([neighbor]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10 still multiplies page by size", finding: finding() }]),
		critic: reviewOut([neighbor, finding()]),
	});

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title).sort(), [finding().title, neighbor.title].sort(), "neither finding the critic kept is dropped");
	assert.equal(outcomes.length, 1);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && result.findings.includes(outcome.finding), "the open prior is a finding the round reports");
	assert.ok(outcome.status === "still_open" && outcome.finding.title === finding().title, "the open prior is its own finding, not the neighbor");
	assert.equal(unsettledReasons(result.residualRisks).length, 0);
});

test("a still-present P1 prior stops blocking only as fixed or not reproduced: neither the re-check nor the critic can lower it out", async (t) => {
	const lowered = finding({ severity: "P3" });
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10 still multiplies page by size", finding: lowered }]),
		critic: reviewOut([lowered]),
	});

	const { result, outcomes } = await s.run([prior()]);

	const [criticPrompt] = s.prompts("critic");
	assert.ok(criticPrompt.includes('"severity": "P1"'), "the critic gets the prior's severity, not the re-check's");
	assert.ok(!criticPrompt.includes('"severity": "P3"'));
	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.severity]), [[finding().title, "P1"]]);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0], "the prior stays open as the finding the round reports");
	assert.equal(unsettledReasons(result.residualRisks).length, 0);
});

test("a P3 neighbor the critic anchors on the prior's line cannot lower the prior: it stays open at P1 with its own content", async (t) => {
	const neighbor = finding({ severity: "P3", title: "Rename the offset variable", lineStart: 11, lineEnd: 11, whyItBreaks: "The name hides that it is an offset." });
	const s = setup(t, {
		review: reviewOut([neighbor]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() }]),
		// The critic's matcher prefers the nearest line, so this reads as the prior kept at P3.
		critic: reviewOut([{ ...neighbor, lineStart: 10, lineEnd: 10 }]),
	});

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.severity]), [[finding().title, finding().whyItBreaks, "P1"]]);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
	assert.equal(unsettledReasons(result.residualRisks).length, 0);
});

const OTHER_PRIOR = finding({ title: "Empty list crashes", lineStart: 30, lineEnd: 30, whyItBreaks: "items[0] is read without a length check." });
const SAME_FINDING_FOR_BOTH = verifyOut([
	{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
	{ index: 1, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
]);

test("one kept finding settles one prior: a second prior the re-check answered with the same finding is not settled", async (t) => {
	const s = setup(t, { review: reviewOut(), verify: SAME_FINDING_FOR_BOTH, critic: reviewOut([finding()]) });

	const { result, outcomes } = await s.run([prior(), prior(OTHER_PRIOR)]);

	// One candidate, so the critic cannot keep a copy for each prior.
	const [criticPrompt] = s.prompts("critic");
	assert.equal(criticPrompt.split('"title": "' + finding().title + '"').length - 1, 1, "the critic gets the finding once");
	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["still_open", "inconclusive"]);
	assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes("empty list crashes")), "the second prior is named as unsettled");
});

test("a critic that returns that finding twice fails the round: a second copy cannot settle the second prior", async (t) => {
	const s = setup(t, { review: reviewOut(), verify: SAME_FINDING_FOR_BOTH, critic: reviewOut([finding(), finding()]) });

	await assert.rejects(s.run([prior(), prior(OTHER_PRIOR)]), /finding was not in the candidate review/);
});

// --- the delta review reports a still-present prior in its own words ---

// Same file, category, and start line as the prior; another dedup key, so the
// critic gets both copies of the defect.
const REWORDED = finding({
	title: "First page is never returned",
	whyItBreaks: "The offset of page 1 equals the page size, so every row of the first page is skipped.",
	suggestedFix: "Compute the offset from page - 1.",
	validation: "Request page 1 and compare it with the first rows.",
});
// Another defect the previous round reported at the prior's file, category, and start line.
const SAME_PLACE_PRIOR = finding({
	title: "Last page repeats the first",
	whyItBreaks: "The page count rounds down, so the last page reads offset zero.",
	suggestedFix: "Round the page count up.",
});
const STILL_PRESENT = verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10 still multiplies page by size", finding: finding() }]);

test("a prior the critic keeps only in the delta review's words stays open as the re-emitted finding at the critic's severity", async (t) => {
	const s = setup(t, { review: reviewOut([REWORDED]), verify: STILL_PRESENT, critic: reviewOut([{ ...REWORDED, severity: "P2", confidence: 0.8 }]) });

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.suggestedFix, f.validation, f.severity, f.confidence]), [
		[finding().title, finding().whyItBreaks, finding().suggestedFix, finding().validation, "P2", 0.8],
	]);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && result.findings.includes(outcome.finding), "the open prior is the finding the round reports");
	assert.ok(outcome.status === "still_open" && outcome.overruled === true, "the outcome says the critic was overruled, so the adapter makes the next round full");
	assert.equal(unsettledReasons(result.residualRisks).length, 0);
});

for (const [name, kept] of [
	["the re-emitted finding's", finding({ severity: "P3", confidence: 0.5 })],
	["the delta review's", { ...REWORDED, severity: "P3", confidence: 0.5 }],
] as const) {
	test("a P2 prior the critic keeps at P3 in " + name + " words stays open at P2", async (t) => {
		const p2 = finding({ severity: "P2" });
		const s = setup(t, {
			review: reviewOut([{ ...REWORDED, severity: "P3" }]),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: p2 }]),
			critic: reviewOut([kept]),
		});

		const { result, outcomes } = await s.run([prior(p2)]);

		assert.equal(result.verdict, "changes_requested");
		// A P2 finding needs confidence 0.7, so it carries the re-emitted finding's 0.9, not the critic's 0.5.
		assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.severity, f.confidence]), [[p2.title, p2.whyItBreaks, "P2", 0.9]]);
		const [outcome] = outcomes;
		assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
		assert.ok(outcome.status === "still_open" && outcome.overruled === true, "a raised severity overrules the critic too, so the next round is full");
		assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), []);
	});
}

test("the floor is the prior's severity, also when the re-check rated the defect higher", async (t) => {
	const p2 = finding({ severity: "P2" });
	const raised = finding({ severity: "P0" });
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: raised }]),
		critic: reviewOut([finding({ severity: "P3", confidence: 0.5 })]),
	});

	const { result, outcomes } = await s.run([prior(p2)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.severity, f.confidence]), [["P2", 0.9]]);
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["still_open"]);
});

// Another defect on the prior's start line, which the delta review reports beside its own words for the prior's defect.
const SECOND_DEFECT = finding({
	severity: "P0",
	title: "Page size of zero divides by zero",
	whyItBreaks: "The page count divides by size without a zero check.",
	suggestedFix: "Reject a size of zero.",
});

for (const [name, kept] of [
	["the second defect first", [SECOND_DEFECT, REWORDED]],
	["the reworded prior first", [REWORDED, SECOND_DEFECT]],
] as const) {
	test("two kept findings at the prior's place, " + name + ": neither stands in, whatever the critic's order", async (t) => {
		const s = setup(t, { review: reviewOut([REWORDED, SECOND_DEFECT]), verify: STILL_PRESENT, critic: reviewOut(kept) });

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(result.findings.map((f) => [f.title, f.severity]), kept.map((f) => [f.title, f.severity]), "both kept findings stay as the critic returned them");
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
		assert.deepEqual(unsettledReasons(result.residualRisks), [
			"the re-check confirmed it at this head, but the critic did not keep the re-emitted finding",
		]);
	});
}

test("a P1 prior that shares its place with a still-present P3 prior is not credited", async (t) => {
	const p3 = { ...SAME_PLACE_PRIOR, severity: "P3" as const, confidence: 0.5 };
	const s = setup(t, {
		review: reviewOut([REWORDED]),
		verify: verifyOut([
			{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
			{ index: 1, disposition: "still_present", evidence: "src/page.ts:10", finding: p3 },
		]),
		critic: reviewOut([REWORDED]),
	});

	const { result, outcomes } = await s.run([prior(), prior(p3)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title), [REWORDED.title]);
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["inconclusive", "inconclusive"]);
	assert.equal(unsettledReasons(result.residualRisks).length, 1, "only the P1 prior blocks");
});

for (const [name, overrides] of [
	["category", { category: "validation" }],
	["file", { file: "src/other.ts" }],
] as const) {
	test("a kept finding on the prior's start line in another " + name + " does not stand in for it", async (t) => {
		const other = { ...REWORDED, ...overrides };
		const s = setup(t, { review: reviewOut([other]), verify: STILL_PRESENT, critic: reviewOut([other]) });

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(result.findings.map((f) => f.title), [REWORDED.title], "the other finding is reported as its own finding");
		assert.deepEqual(unsettledReasons(result.residualRisks), [
			"the re-check confirmed it at this head, but the critic did not keep the re-emitted finding",
		]);
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	});
}

for (const [name, ownAt] of [["first", 0], ["last", 1]] as const) {
	test("a prior the critic keeps " + name + ", beside the delta review's finding at the same place, links to its own, and both stay as the critic returned them", async (t) => {
		const kept = [finding(), { ...REWORDED, severity: "P3" as const, confidence: 0.5 }];
		if (ownAt === 1) kept.reverse();
		const s = setup(t, { review: reviewOut([REWORDED]), verify: STILL_PRESENT, critic: reviewOut(kept) });

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(
			result.findings.map((f) => [f.title, f.whyItBreaks, f.severity, f.confidence]),
			kept.map((f) => [f.title, f.whyItBreaks, f.severity, f.confidence]),
		);
		const [outcome] = outcomes;
		assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[ownAt], "the prior links to its own finding");
		assert.ok(outcome.status === "still_open" && outcome.overruled === undefined, "a finding the critic kept as it stands overrules nothing");
		assert.equal(unsettledReasons(result.residualRisks).length, 0);
	});
}

test("a second prior answered with the same finding is not credited with a delta review finding at that place, so nothing is reported twice", async (t) => {
	const s = setup(t, { review: reviewOut([REWORDED]), verify: SAME_FINDING_FOR_BOTH, critic: reviewOut([finding(), REWORDED]) });

	const { result, outcomes } = await s.run([prior(), prior(OTHER_PRIOR)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title), [finding().title, REWORDED.title], "each finding once, in its own words");
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["still_open", "inconclusive"]);
	assert.ok(outcomes[0].status === "still_open" && outcomes[0].finding === result.findings[0]);
	assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes("empty list crashes")), "the second prior is named as unsettled");
});

test("a kept delta review finding at a place two dropped priors share is credited to neither", async (t) => {
	const s = setup(t, {
		review: reviewOut([REWORDED]),
		verify: verifyOut([
			{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
			{ index: 1, disposition: "still_present", evidence: "src/page.ts:10", finding: SAME_PLACE_PRIOR },
		]),
		critic: reviewOut([REWORDED]),
	});

	const { result, outcomes } = await s.run([prior(), prior(SAME_PLACE_PRIOR)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title), [REWORDED.title], "the kept finding is reported in its own words");
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["inconclusive", "inconclusive"]);
	for (const title of ["off-by-one drops the first page", "last page repeats the first"]) {
		assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes(title)), title + " is named as unsettled");
	}
});

test("a P3 prior the critic keeps as it stands is open and overrules nothing", async (t) => {
	const p3 = finding({ severity: "P3", confidence: 0.5 });
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: p3 }]),
		critic: reviewOut([p3]),
	});

	const { result, outcomes } = await s.run([prior(p3)]);

	assert.equal(result.verdict, "pass");
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
	assert.ok(outcome.status === "still_open" && outcome.overruled === undefined, "the round reports what the critic returned, so it still vouches for the whole pull request");
});

test("a P3 prior is not credited: a blocking finding the critic kept at its place stays in its own words", async (t) => {
	const p3 = finding({ severity: "P3", confidence: 0.5 });
	const s = setup(t, {
		review: reviewOut([REWORDED]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: p3 }]),
		critic: reviewOut([REWORDED]),
	});

	const { result, outcomes } = await s.run([prior(p3)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.severity]), [[REWORDED.title, "P1"]]);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), [], "an unsettled P3 prior blocks nothing");
});

test("a prior whose re-emitted finding was folded into another prior's is not credited with a delta review finding at that place", async (t) => {
	// Same dedup key as finding(), so the critic gets one candidate for both priors.
	const folded = finding({ suggestedFix: "Subtract one from page before multiplying." });
	const s = setup(t, {
		review: reviewOut([REWORDED]),
		verify: verifyOut([
			{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
			{ index: 1, disposition: "still_present", evidence: "src/page.ts:10", finding: folded },
		]),
		critic: reviewOut([finding(), REWORDED]),
	});

	const { result, outcomes } = await s.run([prior(), prior(OTHER_PRIOR)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.suggestedFix]), [
		[finding().title, finding().suggestedFix],
		[REWORDED.title, REWORDED.suggestedFix],
	], "each kept finding once, in its own words");
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["still_open", "inconclusive"]);
	assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes("empty list crashes")), "the second prior is named as unsettled");
});

test("two priors answered with one finding the critic dropped are not both credited: no finding is reported twice", async (t) => {
	const rewordedAgain = finding({ title: "Pagination starts one page late", whyItBreaks: "Rows one to size are never read.", suggestedFix: "Start the first page at zero." });
	const s = setup(t, {
		review: reviewOut([REWORDED, rewordedAgain]),
		verify: SAME_FINDING_FOR_BOTH,
		critic: reviewOut([REWORDED, rewordedAgain]),
	});

	const { result, outcomes } = await s.run([prior(), prior(OTHER_PRIOR)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title), [REWORDED.title, rewordedAgain.title], "both kept findings stay as the critic returned them");
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["inconclusive", "inconclusive"]);
	for (const title of ["off-by-one drops the first page", "empty list crashes"]) {
		assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes(title)), title + " is named as unsettled");
	}
});

test("a prior the critic dropped is never credited with another prior's own finding at the same place", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([
			{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() },
			{ index: 1, disposition: "still_present", evidence: "src/page.ts:10", finding: SAME_PLACE_PRIOR },
		]),
		critic: reviewOut([SAME_PLACE_PRIOR]),
	});

	const { result, outcomes } = await s.run([prior(), prior(SAME_PLACE_PRIOR)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => f.title), [SAME_PLACE_PRIOR.title]);
	assert.deepEqual(outcomes.map((outcome) => outcome.status), ["inconclusive", "still_open"]);
	assert.ok(outcomes[1].status === "still_open" && outcomes[1].finding === result.findings[0], "the second prior keeps its own finding");
	assert.deepEqual(unsettledReasons(result.residualRisks), [
		"the re-check confirmed it at this head, but the critic did not keep the re-emitted finding",
	]);
});

// --- the delta review reports a still-present prior from another line ---

// The recorded shape: the re-check re-emits the prior at lines 5-8, and the
// delta review reports the same defect at lines 6-7 in its own words.
const SPAN = finding({ lineStart: 5, lineEnd: 8 });
const SPAN_STILL_PRESENT = verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:5", finding: SPAN }]);
const INSIDE = { ...REWORDED, lineStart: 6, lineEnd: 7 };
const SPAN_UNSETTLED =
	'Prior P1 finding "off-by-one drops the first page" (src/page.ts:5) was not settled by this round: the re-check confirmed it at this head, but the critic did not keep the re-emitted finding. Confirm it by hand before merging.';

test("a prior the critic keeps only as the delta review's finding on overlapping lines stays open as the re-emitted finding at the critic's severity", async (t) => {
	const s = setup(t, { review: reviewOut([INSIDE]), verify: SPAN_STILL_PRESENT, critic: reviewOut([{ ...INSIDE, severity: "P2", confidence: 0.8 }]) });

	const { result, outcomes } = await s.run([prior(SPAN)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.suggestedFix, f.validation, f.lineStart, f.lineEnd, f.severity, f.confidence]), [
		[SPAN.title, SPAN.whyItBreaks, SPAN.suggestedFix, SPAN.validation, 5, 8, "P2", 0.8],
	]);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && result.findings.includes(outcome.finding), "the open prior is the finding the round reports");
	assert.ok(outcome.status === "still_open" && outcome.overruled === true, "only the re-check vouches for the reported text, so the next round is full");
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), []);
});

for (const [name, reEmitted, status] of [
	["starts on the line after the re-emitted finding ends does not stand in", finding({ lineStart: 5, lineEnd: 5 }), "inconclusive"],
	["starts on the re-emitted finding's last line stands in", finding({ lineStart: 5, lineEnd: 6 }), "still_open"],
	["ends on the re-emitted finding's first line stands in", finding({ lineStart: 7, lineEnd: 9 }), "still_open"],
	["ends on the line before the re-emitted finding starts does not stand in", finding({ lineStart: 8, lineEnd: 9 }), "inconclusive"],
] as const) {
	test("a kept finding that " + name + " for the prior", async (t) => {
		const s = setup(t, {
			review: reviewOut([INSIDE]),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:5", finding: reEmitted }]),
			critic: reviewOut([INSIDE]),
		});

		const { result, outcomes } = await s.run([prior(reEmitted)]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(outcomes.map((outcome) => outcome.status), [status]);
		assert.deepEqual(result.findings.map((f) => f.title), [status === "still_open" ? reEmitted.title : INSIDE.title]);
		assert.deepEqual(
			result.residualRisks.filter((risk) => risk.blocks).map((risk) => risk.text),
			status === "still_open" ? [] : [SPAN_UNSETTLED.replace("page.ts:5", "page.ts:" + reEmitted.lineStart)],
		);
	});
}

test("a kept finding on overlapping lines in another category does not stand in for the prior", async (t) => {
	const other = { ...INSIDE, category: "validation" as const };
	const s = setup(t, { review: reviewOut([other]), verify: SPAN_STILL_PRESENT, critic: reviewOut([other]) });

	const { result, outcomes } = await s.run([prior(SPAN)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.category]), [[INSIDE.title, "validation"]], "the other finding is reported as its own finding");
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks).map((risk) => risk.text), [SPAN_UNSETTLED]);
});

test("a kept finding on the re-emitted finding's start line stands in before one that only overlaps it", async (t) => {
	const wide = finding({ lineStart: 6, lineEnd: 13 });
	const overlapping = { ...SECOND_DEFECT, lineStart: 12, lineEnd: 13 };
	const s = setup(t, {
		review: reviewOut([INSIDE, overlapping]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:6", finding: wide }]),
		critic: reviewOut([INSIDE, overlapping]),
	});

	const { result, outcomes } = await s.run([prior(wide)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.lineStart, f.lineEnd, f.severity]), [
		[wide.title, 6, 13, "P1"],
		[overlapping.title, 12, 13, "P0"],
	], "the finding on the start line stands in, and the other stays as the critic returned it");
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0] && outcome.overruled === true);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), []);
});

// Another defect on lines that overlap the recorded shape's re-emitted finding.
const ALSO_INSIDE = { ...SECOND_DEFECT, lineStart: 7, lineEnd: 8 };

for (const [name, kept] of [
	["the reworded prior first", [INSIDE, ALSO_INSIDE]],
	["the second defect first", [ALSO_INSIDE, INSIDE]],
] as const) {
	test("two kept findings on lines that overlap the re-emitted finding's, " + name + ": neither stands in, whatever the critic's order", async (t) => {
		const s = setup(t, { review: reviewOut([INSIDE, ALSO_INSIDE]), verify: SPAN_STILL_PRESENT, critic: reviewOut(kept) });

		const { result, outcomes } = await s.run([prior(SPAN)]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(result.findings.map((f) => [f.title, f.severity]), kept.map((f) => [f.title, f.severity]), "both kept findings stay as the critic returned them");
		assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
		assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks).map((risk) => risk.text), [SPAN_UNSETTLED]);
	});
}

// Two priors whose re-emitted findings do not overlap, and a kept finding that overlaps both.
const LOW = finding({ lineStart: 5, lineEnd: 6 });
const HIGH = { ...OTHER_PRIOR, lineStart: 8, lineEnd: 9 };
const BRIDGE = { ...REWORDED, lineStart: 6, lineEnd: 8 };

for (const [name, order] of [["first", [0, 1]], ["second", [1, 0]]] as const) {
	test("a kept finding that overlaps the re-emitted findings of two priors stands in for neither, the " + name + " prior re-checked first", async (t) => {
		const answers = [
			{ index: 0, disposition: "still_present", evidence: "src/page.ts:5", finding: LOW },
			{ index: 1, disposition: "still_present", evidence: "src/page.ts:8", finding: HIGH },
		];
		const s = setup(t, { review: reviewOut([BRIDGE]), verify: verifyOut(order.map((i) => answers[i])), critic: reviewOut([BRIDGE]) });

		const { result, outcomes } = await s.run([prior(LOW), prior(HIGH)]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(result.findings.map((f) => [f.title, f.lineStart, f.lineEnd]), [[BRIDGE.title, 6, 8]], "the kept finding is reported in its own words");
		assert.deepEqual(outcomes, [{ status: "inconclusive" }, { status: "inconclusive" }]);
		for (const title of ["off-by-one drops the first page", "empty list crashes"]) {
			assert.ok(result.residualRisks.some((risk) => risk.blocks && risk.text.includes(title)), title + " is named as unsettled");
		}
	});
}

// The other prior's re-emitted finding overlaps the first prior's, not the kept finding.
for (const [name, other, keptToo, otherStatus] of [
	["a P3 prior the critic dropped", { ...HIGH, severity: "P3", confidence: 0.5 }, [], "inconclusive"],
	["a prior linked to its own finding", HIGH, [HIGH], "still_open"],
] as const) {
	test("the re-emitted finding of " + name + " on overlapping lines leaves the first prior without a stand-in", async (t) => {
		const s = setup(t, {
			review: reviewOut([INSIDE]),
			verify: verifyOut([
				{ index: 0, disposition: "still_present", evidence: "src/page.ts:5", finding: SPAN },
				{ index: 1, disposition: "still_present", evidence: "src/page.ts:8", finding: other },
			]),
			critic: reviewOut([INSIDE, ...keptToo]),
		});

		const { result, outcomes } = await s.run([prior(SPAN), prior(other)]);

		assert.equal(result.verdict, "changes_requested");
		assert.deepEqual(result.findings.map((f) => f.title), [INSIDE.title, ...keptToo.map((f) => f.title)], "the kept findings stay as the critic returned them");
		assert.deepEqual(outcomes.map((outcome) => outcome.status), ["inconclusive", otherStatus]);
		assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks).map((risk) => risk.text), [SPAN_UNSETTLED]);
	});
}

test("a P3 prior gets no stand-in on overlapping lines either: the blocking finding the critic kept stays in its own words", async (t) => {
	const p3 = { ...SPAN, severity: "P3" as const, confidence: 0.5 };
	const s = setup(t, {
		review: reviewOut([INSIDE]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:5", finding: p3 }]),
		critic: reviewOut([INSIDE]),
	});

	const { result, outcomes } = await s.run([prior(p3)]);

	assert.equal(result.verdict, "changes_requested");
	assert.deepEqual(result.findings.map((f) => [f.title, f.severity]), [[INSIDE.title, "P1"]]);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), [], "an unsettled P3 prior blocks nothing");
});

test("a prior the critic keeps at P3 as the delta review's finding on overlapping lines stays open at the prior's severity", async (t) => {
	const s = setup(t, { review: reviewOut([INSIDE]), verify: SPAN_STILL_PRESENT, critic: reviewOut([{ ...INSIDE, severity: "P3", confidence: 0.5 }]) });

	const { result, outcomes } = await s.run([prior(SPAN)]);

	assert.equal(result.verdict, "changes_requested");
	// A P1 finding needs more confidence than 0.5, so it carries the re-emitted finding's 0.9.
	assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.lineStart, f.lineEnd, f.severity, f.confidence]), [[SPAN.title, SPAN.whyItBreaks, 5, 8, "P1", 0.9]]);
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0] && outcome.overruled === true);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), []);
});

// --- a still-open prior is carried only at its own place ---

// The re-check answers the prior at src/page.ts:10, a path of the pull request
// that the delta, which by default changes only b.ts, did not touch. Each place
// moves the prior away from that answer, or adds the prior's file to the delta.
const PAGE_IN_DELTA: Partial<DeltaDiff> = {
	changedFiles: [{ path: "b.ts", surface: "source" }, { path: "src/page.ts", surface: "source" }],
};
const P3_AT_10 = finding({ severity: "P3", confidence: 0.5 });

for (const [settledBy, reEmitted, plan, verdict, overruled] of [
	["its own re-emitted finding", finding(), { review: reviewOut(), critic: reviewOut([finding()]) }, "changes_requested", undefined],
	["a stand-in", finding(), { review: reviewOut([REWORDED]), critic: reviewOut([REWORDED]) }, "changes_requested", true],
	["its own re-emitted P3 finding", P3_AT_10, { review: reviewOut(), critic: reviewOut([P3_AT_10]) }, "pass", undefined],
] as const) {
	for (const [where, place, delta, unanchored] of [
		["on the prior's first line in a file the delta did not touch", {}, {}, undefined],
		["on the prior's first line, short of its last line,", { lineEnd: 13 }, {}, undefined],
		["inside the prior's lines, off its first line,", { lineStart: 9, lineEnd: 11 }, {}, true],
		["on the line before the prior's", { lineStart: 11, lineEnd: 12 }, {}, true],
		["in another untouched file of the pull request than the prior's", { file: "a.ts" }, {}, true],
		["on the prior's first line in another category", { category: "validation" }, {}, true],
		["on the prior's first line in a file the delta changed", {}, PAGE_IN_DELTA, true],
	] as const) {
		test("a prior kept open by " + settledBy + " " + where + " is " + (unanchored ? "unanchored" : "anchored") + ", and the round reports what an anchored one does", async (t) => {
			const s = setup(t, { ...plan, verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: reEmitted }]) }, delta);

			const { result, outcomes } = await s.run([prior({ ...reEmitted, ...place })]);

			assert.equal(result.verdict, verdict);
			assert.deepEqual(result.findings.map((f) => [f.title, f.whyItBreaks, f.file, f.lineStart, f.lineEnd, f.severity, f.confidence]), [
				[reEmitted.title, reEmitted.whyItBreaks, "src/page.ts", 10, 10, reEmitted.severity, reEmitted.confidence],
			]);
			assert.deepEqual(result.residualRisks, []);
			const [outcome] = outcomes;
			assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
			assert.equal(outcome.overruled, overruled);
			assert.equal(outcome.unanchored, unanchored);
		});
	}
}

test("a prior kept open by a finding that starts above the prior's first line and covers it is unanchored", async (t) => {
	const wide = finding({ lineStart: 10, lineEnd: 12 });
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: wide }]),
		critic: reviewOut([wide]),
	});

	const { result, outcomes } = await s.run([prior({ ...wide, lineStart: 11 })]);

	assert.equal(result.verdict, "changes_requested");
	const [outcome] = outcomes;
	assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
	assert.equal(outcome.unanchored, true);
});

// git lists neither path for the pull request, so nothing shows that the prior's file is unchanged.
for (const [name, file, delta] of [
	// A model can write ./src/page.ts for src/page.ts, and a comparison of path text does not see that the delta changed it.
	["written as ./src/page.ts, where the delta changed src/page.ts,", "./src/page.ts", PAGE_IN_DELTA],
	["outside the pull request's changed paths, which the delta did not touch,", "src/outside.ts", {}],
] as const) {
	test("a prior at a path " + name + " is unanchored, though the re-check answers at that path and line", async (t) => {
		const there = finding({ file });
		const s = setup(t, {
			review: reviewOut(),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: there }]),
			critic: reviewOut([there]),
		}, delta);

		const { result, outcomes } = await s.run([prior(there)]);

		assert.equal(result.verdict, "changes_requested");
		const [outcome] = outcomes;
		assert.ok(outcome.status === "still_open" && outcome.finding === result.findings[0]);
		assert.equal(outcome.unanchored, true);
	});
}

for (const [name, reviewSeverity, kept] of [
	["an equally severe", "P1", "P1"],
	["a more severe", "P0", "P0"],
	["a less severe", "P2", "P1"],
] as const) {
	test("the same defect from " + name + " delta review finding and the re-check reaches the critic once, as the re-emitted finding", async (t) => {
		// Same dedup key, different fix text.
		const fromReview = finding({ severity: reviewSeverity, suggestedFix: "Subtract one from page before multiplying." });
		const s = setup(t, {
			review: reviewOut([fromReview]),
			verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() }]),
			critic: reviewOut([finding({ severity: kept })]),
		});

		const { result, outcomes } = await s.run([prior()]);

		const [criticPrompt] = s.prompts("critic");
		assert.ok(!criticPrompt.includes(fromReview.suggestedFix), "the delta review's copy is the duplicate that goes");
		for (const severity of ["P0", "P1", "P2"]) {
			assert.equal(criticPrompt.includes('"severity": "' + severity + '"'), severity === kept, "the critic gets it once, at the more severe of the two");
		}
		assert.deepEqual(result.findings.map((f) => [f.severity, f.suggestedFix]), [[kept, finding().suggestedFix]]);
		assert.deepEqual(outcomes.map((outcome) => outcome.status), ["still_open"]);
		assert.equal(unsettledReasons(result.residualRisks).length, 0);
	});
}

test("two delta review findings that share a dedup key both reach the critic, as in a full round", async (t) => {
	const first = finding({ file: "b.ts", lineStart: 1, lineEnd: 1, suggestedFix: "Clamp the offset at zero." });
	const second = finding({ file: "b.ts", lineStart: 1, lineEnd: 1, severity: "P2", suggestedFix: "Reject a page size over the quota." });
	const s = setup(t, {
		review: reviewOut([first, second]),
		verify: verifyOut([{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" }]),
		critic: reviewOut([first, second]),
	});

	const { result } = await s.run([prior()]);

	assert.deepEqual(result.findings.map((f) => f.suggestedFix).sort(), [first.suggestedFix, second.suggestedFix].sort());
});

test("a re-check residual whose blocks flag is not a boolean is read as blocking", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: {
			summary: "re-checked",
			dispositions: [{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" }],
			checked: ["re-read the code at HEAD"],
			residual_risks: [{ text: "Prior 0 is still unverified on the empty-page path.", blocks: null }],
		},
		critic: reviewOut(),
	});

	const { result } = await s.run([prior()]);

	assert.equal(result.verdict, "needs_human");
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks).map((risk) => risk.text), [
		"Prior 0 is still unverified on the empty-page path.",
	]);
});

for (const [name, plan, overrides] of [
	["small", { review: reviewOut() }, {}],
	["large", { map: MAP_ONE_SURFACE, deep: reviewOut() }, { deep: true }],
] as const) {
	test("a blocking residual from the re-check survives the critic on the " + name + " path", async (t) => {
		const unconfirmed = { text: "Could not confirm the empty-page path of prior 0 at HEAD.", blocks: true };
		const s = setup(t, {
			...plan,
			verify: verifyOut([{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" }], [unconfirmed]),
			critic: reviewOut(),
		}, {}, overrides);

		const { result, outcomes } = await s.run([prior()]);

		assert.equal(result.verdict, "needs_human");
		assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), [unconfirmed]);
		assert.deepEqual(outcomes, [{ status: "fixed" }]);
	});
}

test("all priors re-checked as fixed or not reproduced plus a clean delta can pass", async (t) => {
	const s = setup(t, {
		review: reviewOut(),
		verify: verifyOut([
			{ index: 0, disposition: "fixed", evidence: "src/page.ts:10 now uses (page - 1) * size" },
			{ index: 1, disposition: "not_reproduced", evidence: "src/page.ts:30 guards the empty list" },
		]),
		critic: reviewOut(),
	});

	const { result, outcomes } = await s.run([prior(), prior(finding({ title: "Empty list crashes", lineStart: 30, lineEnd: 30 }))]);

	assert.equal(result.verdict, "pass");
	assert.deepEqual(outcomes, [{ status: "fixed" }, { status: "not_reproduced" }]);
	assert.deepEqual(result.residualRisks.filter((risk) => risk.blocks), []);
});
