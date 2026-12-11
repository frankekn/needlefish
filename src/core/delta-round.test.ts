import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { reviewDeltaRound } from "./review";
import type { DeltaDiff, PriorFinding } from "./delta-round";
import { commitAll, headSha, initRepo } from "../shared/codex-runner-test-fixtures";
import type { Bundle, Finding, ResidualRisk } from "../shared/schema";

// Each pass gets its own canned answer: an object is the JSON the stub
// returns, "fail" exits 1, and "hang" never answers.
type Pass = "review" | "verify" | "critic" | "map" | "deep";
type Plan = Partial<Record<Pass, unknown>>;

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
	assert.equal(result.verdict, "needs_human");
	assert.deepEqual(unsettledReasons(result.residualRisks), [
		"the re-check confirmed it at this head, but the critic kept the re-emitted finding only as non-blocking",
	]);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
});

test("a critic that keeps only a P3 neighbor but anchors it on the prior's line does not settle the prior", async (t) => {
	const neighbor = finding({ severity: "P3", title: "Rename the offset variable", lineStart: 11, lineEnd: 11, whyItBreaks: "The name hides that it is an offset." });
	const s = setup(t, {
		review: reviewOut([neighbor]),
		verify: verifyOut([{ index: 0, disposition: "still_present", evidence: "src/page.ts:10", finding: finding() }]),
		// The critic's matcher prefers the nearest line, so this reads as the prior kept at P3.
		critic: reviewOut([{ ...neighbor, lineStart: 10, lineEnd: 10 }]),
	});

	const { result, outcomes } = await s.run([prior()]);

	assert.equal(result.verdict, "needs_human");
	assert.equal(unsettledReasons(result.residualRisks).length, 1);
	assert.deepEqual(outcomes, [{ status: "inconclusive" }]);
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
