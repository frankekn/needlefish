// Replays recorded round draws through the eval harness of a given checkout. No model call:
// a stub in place of the codex CLI answers each pass with the answer the model gave in the
// recorded draw. It shows what a checkout concludes from exactly those model answers.
// Usage: node replay.mjs <checkout> <out-dir> <recorded-report.json>...
// Each report needs its `<report>.transcripts/` directory next to it. Per-draw stubs and
// reports go to <out-dir>, and <out-dir>/summary.json compares every draw with the record.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const say = (line) => process.stdout.write(`${line}\n`);

const [checkout, out, ...reports] = process.argv.slice(2);
if (!checkout || !out || reports.length === 0) {
	say("usage: node replay.mjs <checkout> <out-dir> <recorded-report.json>...");
	process.exit(2);
}
const outDir = path.resolve(out);
const label = path.basename(outDir);
mkdirSync(outDir, { recursive: true });

const STUB = (answers) => `#!/usr/bin/env node
const fs = require("node:fs");
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => { input += chunk; });
process.stdin.on("end", () => {
  const out = process.argv[process.argv.indexOf("--output-last-message") + 1];
  const pass = input.includes("re-checking findings that an earlier review round") ? "verify"
    : input.includes("adversarial critic") ? "critic"
    : input.includes("strict local PR review agent") ? "review" : "other";
  const answer = JSON.parse(fs.readFileSync(${JSON.stringify(answers)}, "utf8"))[pass];
  if (typeof answer !== "string") { process.stderr.write("replay stub: no recorded answer for pass " + pass); process.exit(1); }
  fs.writeFileSync(out, answer);
});
`;

function firstAnswer(raw) {
	const start = raw.indexOf("```json\n");
	if (start < 0) return undefined;
	const body = start + 8;
	for (let end = raw.indexOf("\n```", body); end >= 0; end = raw.indexOf("\n```", end + 1)) {
		const text = raw.slice(body, end);
		try {
			return { json: JSON.parse(text), text: "```json\n" + text + "\n```\n" };
		} catch {
			// A fence inside a JSON string: try the next one.
		}
	}
	return undefined;
}

const hit = (x) => x.score.verdictMatch === true && x.score.recall === true && x.score.falsePositive === false && x.roundOutcomesMatch === true;
const rows = [];
for (const reportPath of reports) {
	const recorded = JSON.parse(readFileSync(reportPath, "utf8"));
	const run = recorded.gitSha.slice(0, 7);
	for (const entry of recorded.results) {
		const id = entry.fixtureId;
		const name = `${run}-${id}-draw${entry.draw + 1}`;
		const transcript = JSON.parse(readFileSync(`${reportPath}.transcripts/${id}-draw${entry.draw + 1}.json`, "utf8"));
		const raw = transcript.result?.rawOutputs;
		if (!Array.isArray(raw) || raw.length < 2 || raw.length > 3) {
			rows.push({ name, id, error: `unexpected rawOutputs (${Array.isArray(raw) ? raw.length : "none"})` });
			continue;
		}
		// A recorded raw output is the model's answer followed by the CLI's raw streams, which
		// repeat it. The answer is the first fenced block that parses as JSON.
		const parsed = raw.map(firstAnswer);
		if (parsed.some((answer) => !answer)) {
			rows.push({ name, id, error: "a recorded output has no fenced JSON answer" });
			continue;
		}
		// The critic answers last. The re-check and the delta review run side by side, so their order varies.
		const verify = parsed.slice(0, -1).find((answer) => Array.isArray(answer.json.dispositions));
		const review = parsed.slice(0, -1).find((answer) => answer !== verify);
		const answers = path.join(outDir, `${name}.answers.json`);
		writeFileSync(answers, JSON.stringify({ verify: verify?.text, review: review?.text, critic: parsed[parsed.length - 1].text }));
		const stub = path.join(outDir, `${name}.stub.js`);
		writeFileSync(stub, STUB(answers));
		chmodSync(stub, 0o755);
		const out = path.join(outDir, `${name}.json`);
		const res = spawnSync(
			"node",
			["--import", "tsx", "eval/run.ts", "--runner", "codex", "--model", "needlefish", "--effort", "high",
				"--provider", "replay", "--route", "replay of recorded model outputs", "--runner-version", "replay",
				"--draws", "1", "--concurrency", "1", "--holdout", "include", "--fixtures", `^${id}$`, "--report", out],
			{ cwd: checkout, encoding: "utf8", env: { ...process.env, CODEX_BIN: stub, CODEX_RETRY_MS: "1" } },
		);
		if (!existsSync(out)) {
			rows.push({ name, id, error: `no report (exit ${res.status}): ${(res.stderr || res.stdout || "").trim().split("\n").slice(-3).join(" | ").slice(0, 300)}` });
			continue;
		}
		const replayed = JSON.parse(readFileSync(out, "utf8")).results[0];
		rows.push({
			name,
			id,
			recorded: { hit: hit(entry), verdict: entry.score.verdict, outcomes: (entry.roundOutcomes ?? []).join(",") },
			replayed: { hit: hit(replayed), verdict: replayed.score.verdict, outcomes: (replayed.roundOutcomes ?? []).join(","), error: replayed.error ?? null },
		});
	}
}

const failed = rows.filter((row) => row.error);
const done = rows.filter((row) => !row.error);
const changed = done.filter((row) => row.recorded.hit !== row.replayed.hit || row.recorded.verdict !== row.replayed.verdict || row.recorded.outcomes !== row.replayed.outcomes);
for (const row of failed) say(`ERROR ${row.name}: ${row.error}`);
for (const row of changed) {
	say(`CHANGED ${row.name}: recorded hit=${row.recorded.hit} ${row.recorded.verdict} [${row.recorded.outcomes}] -> replayed hit=${row.replayed.hit} ${row.replayed.verdict} [${row.replayed.outcomes}]${row.replayed.error ? ` error=${row.replayed.error}` : ""}`);
}
say(`${label}: draws=${rows.length} replayed=${done.length} errors=${failed.length} recordedHits=${done.filter((row) => row.recorded.hit).length} replayedHits=${done.filter((row) => row.replayed.hit).length} changed=${changed.length}`);
writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(rows, null, 2) + "\n");
process.exitCode = failed.length === 0 ? 0 : 1;
