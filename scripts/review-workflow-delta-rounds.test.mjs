import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { workflowRun } from "./workflow-test-helpers.mjs";

// NEEDLEFISH_DELTA_ROUNDS flows from a repo variable (review.yml) or an input
// (action.yml) to the review binary only, and is on only for "1".

const workflow = readFileSync(".github/workflows/review.yml", "utf8");
const actionSteps = parse(readFileSync("action.yml", "utf8")).runs.steps;

function seenFlag(script, binaryName, env) {
	const root = mkdtempSync(join(tmpdir(), "needlefish-delta-flag-"));
	const fakeBin = join(root, "fake-bin");
	const seen = join(root, "seen");
	mkdirSync(fakeBin);
	writeFileSync(
		join(fakeBin, binaryName),
		`#!/usr/bin/env bash\nprintf '<%s>' "\${NEEDLEFISH_DELTA_ROUNDS-unset}" > "$SEEN"\n`,
	);
	chmodSync(join(fakeBin, binaryName), 0o755);
	const result = spawnSync("bash", ["-c", script], {
		cwd: root,
		encoding: "utf8",
		env: {
			...process.env,
			PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
			NEEDLEFISH_BIN: join(fakeBin, binaryName),
			SEEN: seen,
			...env,
		},
	});
	const value = existsSync(seen) ? readFileSync(seen, "utf8") : null;
	rmSync(root, { recursive: true, force: true });
	return { ...result, value };
}

test("review.yml sets NEEDLEFISH_DELTA_ROUNDS from the repo variable on the review step only", () => {
	const steps = parse(workflow).jobs.review.steps;
	const review = steps.find((step) => step.name === "Needlefish review");
	assert.equal(review.env.NEEDLEFISH_DELTA_ROUNDS, "${{ vars.NEEDLEFISH_DELTA_ROUNDS == '1' && '1' || '' }}");
	for (const step of steps) {
		if (step !== review) assert.equal(step.env?.NEEDLEFISH_DELTA_ROUNDS, undefined, step.name);
	}
	const script = workflowRun(workflow, "review", "Needlefish review");
	for (const value of ["1", ""]) {
		const r = seenFlag(script, "needlefish", { PR_NUM: "42", NEEDLEFISH_RUNNER_INPUT: "claude", NEEDLEFISH_DELTA_ROUNDS: value });
		assert.equal(r.status, 0, r.stderr);
		assert.equal(r.value, `<${value}>`);
	}
});

test("action.yml sets NEEDLEFISH_DELTA_ROUNDS on the review step only when delta_rounds is 'true'", () => {
	const review = actionSteps.find((step) => step.name === "Needlefish review");
	assert.equal(review.env.NEEDLEFISH_DELTA_ROUNDS, "${{ inputs.delta_rounds == 'true' && '1' || '' }}");
	assert.equal(parse(readFileSync("action.yml", "utf8")).inputs.delta_rounds.default, "false");
	for (const step of actionSteps) {
		if (step !== review) assert.equal(step.env?.NEEDLEFISH_DELTA_ROUNDS, undefined, step.name ?? step.uses);
	}
	for (const value of ["1", ""]) {
		const r = seenFlag(review.run, "pnpm", { PR_INPUT: "42", TARGET_REPO_PATH: "/nonexistent/target", NEEDLEFISH_DELTA_ROUNDS: value });
		assert.equal(r.status, 0, r.stderr);
		assert.equal(r.value, `<${value}>`);
	}
});
