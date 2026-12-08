import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";

const source = readFileSync(".github/workflows/deploy.yml", "utf8");
const workflow = parse(source);

test("upstream pushes and CI completions cannot deploy over an operator installation", () => {
  assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.equal(workflow.jobs.deploy["runs-on"], "x64-review");
  assert.doesNotMatch(source, /deploy-ubuntu|git fetch|git clone|actions\/checkout|NEEDLEFISH_REF/);
});

test("manual installation check fails when the operator has not installed a release", t => {
  const home = mkdtempSync(join(tmpdir(), "needlefish-missing-self-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const result = spawnSync("bash", ["-c", workflow.jobs.deploy.steps[0].run], {
    encoding: "utf8", env: { ...process.env, HOME: home }, timeout: 5000,
  });
  assert.notEqual(result.status, 0);
});

test("manual review delegates to the local workflow and supports reconciliation input", () => {
  const manual = parse(readFileSync(".github/workflows/hosted-review.yml", "utf8"));
  assert.equal(manual.jobs.review.uses, "./.github/workflows/review.yml");
  assert.equal(manual.jobs.review.with.model, "${{ vars.NEEDLEFISH_MODEL || 'needlefish' }}");
  assert.equal(manual.jobs.review.with.codex_reasoning_effort, "high");
  assert.equal(manual.jobs.review.with.runs_on, "x64-review");
  assert.equal(manual.jobs.review.with.codex_proxy_required, true);
  assert.equal(manual.on.workflow_dispatch.inputs.pr.required, false);
  assert.equal(manual.on.workflow_dispatch.inputs.pr_number.required, false);
  assert.match(manual.jobs.review.with.pr_number, /inputs.pr_number \|\| inputs.pr/);
});

test("review pins no workflow-side model fallback", () => {
  const review = parse(readFileSync(".github/workflows/review.yml", "utf8"));
  const step = review.jobs.review.steps.find((s) => s.name === "Needlefish review");
  assert.equal(Object.hasOwn(step.env, "NEEDLEFISH_MODEL_FALLBACKS"), false);
});

test("own-repo CI stays on a hosted runner with read-only permissions and no secrets", () => {
  const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
  const job = ci.jobs["needlefish-ci"];
  assert.equal(ci.name, "needlefish-ci");
  assert.deepEqual(Object.keys(ci.jobs), ["needlefish-ci"]);
  // Branch protection requires the check by this job name.
  assert.equal(job.name, "needlefish-ci");
  assert.equal(job["runs-on"], "ubuntu-latest");
  assert.deepEqual(ci.permissions, { contents: "read" });
  assert.equal(job.permissions, undefined);
  // Parsed values only, so comments may mention secrets and `secrets['X']` is still caught.
  assert.doesNotMatch(JSON.stringify(ci), /\bsecrets\b/);
});
