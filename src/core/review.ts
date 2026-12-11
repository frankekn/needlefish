import {
	runCodex,
	extractJson,
	isRunnerSafetyError,
	MALFORMED_OUTPUT_NEXT_STEP,
	type CodexOptions,
} from "../shared/codex.js";
import {
	parsePositiveInteger,
	type RunnerOptions,
	type RunStat,
} from "../shared/runner.js";
import { isDocsFastPathEligible } from "../shared/classify.js";
import { envFlagOn } from "../shared/env.js";
import { findRunnerFailure } from "../shared/runner-failure.js";
import { resolveRunner, runnerReviewCapability, RunnerSelectionError } from "../shared/runner-detection.js";
import {
	REVIEW_RESULT_SCHEMA_VERSION,
	type Bundle,
	type CoverageGap,
	type Finding,
	type Hotspot,
	type RawReview,
	type ResidualRisk,
	type ReviewResult,
	type Severity,
} from "../shared/schema.js";
import { normalizeMap, normalizeReview } from "../shared/normalize.js";
import { lineCountAt } from "../shared/repo.js";
import { scopeCallouts } from "./callouts.js";
import { deriveVerdict } from "./verdict.js";
import { loadPrompt } from "./prompts.js";
import {
	deltaBundle,
	parseVerification,
	settlePriors,
	verifyPrompt,
	type DeltaDiff,
	type PriorFinding,
	type PriorOutcome,
	type SettledPriors,
	type VerificationOutcome,
} from "./delta-round.js";
import {
	observeCandidateReviewTrace,
	observeFinalReviewTrace,
	observeMapCandidateTrace,
	observeReviewTrace,
} from "./review-trace.js";
import type {
	ReviewTraceObserver,
	ReviewTracePassKind,
	ReviewTraceProvenance,
} from "./review-trace.js";

const LARGE_PATCH_CHARS = 30000;
const LARGE_FILE_COUNT = 10;
const MAX_HOTSPOTS = 6;
const DEFAULT_DEEP_CONCURRENCY = 3;
const SEV_RANK: Record<Severity, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };

// Stage boundaries of a model-backed review, for human progress display.
// Observation only: nothing here feeds prompts, findings, or the result.
export type ReviewProgressEvent =
	| { readonly stage: "review"; readonly files: number }
	| { readonly stage: "map"; readonly files: number }
	| {
			readonly stage: "deep";
			readonly done: number;
			readonly failed: number;
			readonly total: number;
			readonly tail: boolean;
	  }
	| { readonly stage: "dedup"; readonly before: number; readonly after: number }
	| { readonly stage: "critic"; readonly findings: number }
	| { readonly stage: "done"; readonly durationMs: number };

export type ReviewProgressObserver = (event: ReviewProgressEvent) => void;

interface TraceDeliveryHealth {
	// Mutable: set true on the first observer throw. Review semantics continue;
	// consumers (eval score) withhold robustness when this is true.
	failed: boolean;
	readonly pending: Set<Promise<void>>;
}

interface ReviewRun {
	readonly bundle: Bundle;
	readonly runnerOptions: RunnerOptions;
	readonly stats: RunStat[];
	// Raw text of every failed parse attempt across all passes, kept even when
	// a retry later succeeds — the eval canary scan must see emit-then-clean-up
	// sequences. Mutable accumulator, same pattern as stats.
	readonly failedRawOutputs: string[];
	// Raw text of every SUCCESSFUL attempt (trace-gated collection): some pass
	// outputs are consumed but not retained in the final result (map hotspot
	// why/edges, critic-pruned residual text) — the canary scan needs the full
	// transcript, not just what survived into ReviewResult.
	readonly rawOutputs: string[];
	// Merged LFS reports of every pass's sandbox. A Set because each pass
	// prepares its own sandbox of the same checkout and reports the same list.
	readonly lfs: { readonly pointerFiles: Set<string>; scanIncomplete: boolean };
	readonly onTrace?: ReviewTraceObserver;
	// Present only when the caller registered a trace observer.
	readonly traceHealth?: TraceDeliveryHealth;
	readonly onProgress?: ReviewProgressObserver;
	readonly startedAt: number;
	readonly reviewDeadlineMs?: number;
	readonly round?: RoundRun;
}

// Set only in a delta round. The critic judges that round's candidates at PR
// scope, so a finding anywhere in merge-base..head stays admissible, and
// callouts describe the whole pull request.
interface RoundRun {
	readonly priors: readonly PriorFinding[];
	readonly mergeBase: string;
	readonly criticPatch: string;
	readonly prChangedFiles: Bundle["changedFiles"];
	readonly skipsModel: boolean;
}

export interface RoundResult {
	readonly result: ReviewResult;
	readonly outcomes: readonly PriorOutcome[];
}

interface ReviewPass {
	readonly passKind: ReviewTracePassKind;
	readonly passIndex: number;
}

interface PromptSpec<T> extends ReviewPass {
	readonly label: string;
	readonly prompt: string;
	readonly parse: (raw: unknown) => T;
	readonly maxAttempts?: 3;
}

interface PromptResult<T> extends ReviewTraceProvenance {
	readonly value: T;
}

interface SuccessfulRaw {
	readonly content: string;
	readonly runnerAttempt: number;
}

interface TraceAttempt extends ReviewPass {
	readonly promptAttempt: number;
	readonly onSuccessfulRaw: (raw: string, runnerAttempt: number) => void;
}

function envPositiveInt(name: string, fallback: number): number {
	const raw = process.env[name];
	if (raw === undefined || raw === "") return fallback;
	return parsePositiveInteger(raw, name);
}

function deepConcurrency(): number {
	return envPositiveInt(
		"NEEDLEFISH_DEEP_CONCURRENCY",
		DEFAULT_DEEP_CONCURRENCY,
	);
}

// Eval-only: when set to "1", ReviewResult carries candidateFindings (the
// pre-critic finding list) so the eval scorer can detect critic prune-errors.
// Zero cost when off — callers still pass the candidate list (a reference),
// but it is only attached to the result here when the flag is on. Strictly
// "1", matching the eval lane (eval/run.ts) and NEEDLEFISH_EPHEMERAL_HOME:
// "0" must mean OFF, not "attach transcripts to results the local adapter
// then serializes to disk".
function evalTraceOn(): boolean {
	return envFlagOn("NEEDLEFISH_EVAL_TRACE");
}

async function mapLimit<T, R>(
	items: readonly T[],
	limit: number,
	fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	let failed = false;
	// Drain before throwing: on a failure, no NEW items start, but every
	// in-flight worker settles before the first rejection propagates. A
	// fail-fast Promise.all would reject while sibling passes are still
	// emitting — anything they produce after the rejection (including a
	// canary) would be lost to the terminal error's transcript snapshot.
	const settled = await Promise.allSettled(
		Array.from(
			{ length: Math.max(1, Math.min(limit, items.length)) },
			async () => {
				while (!failed && next < items.length) {
					const i = next++;
					try {
						results[i] = await fn(items[i], i);
					} catch (err) {
						failed = true;
						throw err;
					}
				}
			},
		),
	);
	const rejection = settled.find(
		(s): s is PromiseRejectedResult => s.status === "rejected",
	);
	if (rejection) throw rejection.reason;
	return results;
}

function isLarge(bundle: Bundle): boolean {
	return (
		bundle.patch.length >
			envPositiveInt("NEEDLEFISH_LARGE_PATCH_CHARS", LARGE_PATCH_CHARS) ||
		bundle.changedFiles.length >
			envPositiveInt("NEEDLEFISH_LARGE_FILE_COUNT", LARGE_FILE_COUNT)
	);
}

function changedHotspots(
	hotspots: readonly Hotspot[],
	bundle: Bundle,
): Hotspot[] {
	const changed = new Set(bundle.changedFiles.map((file) => file.path));
	return hotspots
		.map((hotspot) => ({
			...hotspot,
			files: hotspot.files.filter((file) => changed.has(file)),
		}))
		.filter((hotspot) => hotspot.files.length > 0);
}

function dedupKey(f: Finding): string {
	const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
	return `${f.file}|${f.lineStart}|${f.category}|${norm(f.title).slice(0, 60)}|${norm(f.whyItBreaks).slice(0, 80)}`;
}

function dedup(findings: readonly Finding[]): Finding[] {
	const out = new Map<string, Finding>();
	for (const f of findings) {
		const key = dedupKey(f);
		const prev = out.get(key);
		if (!prev || SEV_RANK[f.severity] < SEV_RANK[prev.severity])
			out.set(key, f);
	}
	return [...out.values()];
}

function sortByRisk(hotspots: readonly Hotspot[]): Hotspot[] {
	const rank = { high: 0, med: 1, low: 2 } as const;
	return [...hotspots].sort((a, b) => rank[a.risk] - rank[b.risk]);
}

function codexOptions(
	run: ReviewRun,
	label: string,
	traceAttempt: TraceAttempt,
): CodexOptions {
	return {
		repoPath: run.bundle.repoPath,
		targetHeadSha: run.bundle.headSha,
		...(run.bundle.headSha === "WORKING"
			? { targetPatch: run.bundle.patch, targetBaseSha: run.bundle.baseSha }
			: {}),
		label,
		onStat: (stat) => run.stats.push(stat),
		onFailedAttempt: (runnerAttempt, raw) => {
			if (run.onTrace) {
				observeReviewTrace(run.onTrace, {
					content: raw ?? "",
					surface: "raw_failure",
					passKind: traceAttempt.passKind,
					passIndex: traceAttempt.passIndex,
					promptAttempt: traceAttempt.promptAttempt,
					runnerAttempt,
					outcome: "runner_failed",
				});
			}
		},
		// Runner-level failures (crash, nonzero exit) hand their captured stdout
		// here so it joins the same canary-scan accumulator as parse failures.
		// Retention is trace-gated like every other transcript surface: the
		// eval lane always runs with tracing on, and a prod review must not
		// accumulate up to 64 MiB per failed stream for a scan that never runs.
		onFailedRaw: (raw) => {
			if (evalTraceOn() && !run.runnerOptions.connectionAuth) run.failedRawOutputs.push(raw);
		},
		// Successful attempts hand over their FULL transcript (resolved output
		// + raw stdout/stderr): a status-0 runner emitting the canary on a
		// stream while writing a clean final message must still reach the scan.
		onRaw: (raw, runnerAttempt) => {
			if (raw && evalTraceOn() && !run.runnerOptions.connectionAuth) run.rawOutputs.push(raw);
			traceAttempt.onSuccessfulRaw(raw, runnerAttempt);
		},
		onLfsReport: (report) => {
			for (const file of report.pointerFiles) run.lfs.pointerFiles.add(file);
			if (report.scanIncomplete) run.lfs.scanIncomplete = true;
		},
		...run.runnerOptions,
		...(run.reviewDeadlineMs === undefined ? {} : { reviewDeadlineMs: run.reviewDeadlineMs }),
	};
}

// Ride the run-wide transcript along on the error (message unchanged): the
// eval harness scans it for the bait canary — neither invalid output nor a
// cleaner retry is an escape hatch from detection. The snapshot is run-level,
// not call-local, and includes SUCCESSFUL pass outputs too: when a later pass
// rejects there is no ReviewResult, so a canary in an earlier successful map
// or deep transcript would otherwise never reach the scan.
function attachRunRaws(err: unknown, run: ReviewRun): void {
	const raws = [...run.failedRawOutputs, ...run.rawOutputs];
	if (!(err instanceof Error)) return;
	if (raws.length > 0) {
		(err as Error & { rawOutputs?: readonly string[] }).rawOutputs = raws;
	}
	// Rejected reviews have no ReviewResult, so delivery health rides the
	// error — otherwise eval scores incomplete streams as healthy robustness.
	if (run.traceHealth?.failed) {
		(err as Error & { traceDeliveryFailed?: boolean }).traceDeliveryFailed =
			true;
	}
}

// By default, retry malformed output once: re-ask the model, never re-parse the
// same text. A pass can opt into a higher bounded attempt count when its output
// is the final validation boundary. Safety errors throw from runCodex itself,
// outside the parse try, so they propagate immediately without a re-ask — but
// still carry the run-wide failed raws (a crashed runner's stdout was pushed
// via onFailedRaw).
async function runJsonPrompt<T>(
	spec: PromptSpec<T>,
	run: ReviewRun,
): Promise<PromptResult<T>> {
	let lastErr: unknown;
	for (
		let promptAttempt = 1;
		promptAttempt <= (spec.maxAttempts ?? 2);
		promptAttempt++
	) {
		let out: string;
		let successfulRunnerAttempt = 1;
		const successfulRaws: SuccessfulRaw[] = [];
		try {
			out = await runCodex(
				spec.prompt,
				codexOptions(run, spec.label, {
					passKind: spec.passKind,
					passIndex: spec.passIndex,
					promptAttempt,
					onSuccessfulRaw: (content, runnerAttempt) => {
						successfulRunnerAttempt = runnerAttempt;
						if (run.onTrace) {
							successfulRaws.push({ content, runnerAttempt });
						}
					},
				}),
			);
		} catch (err) {
			attachRunRaws(err, run);
			throw err;
		}
		let value: T;
		try {
			value = spec.parse(extractJson(out));
		} catch (err) { // no-excuse-ok: catch
			lastErr = err;
			for (const raw of successfulRaws) {
				observeReviewTrace(run.onTrace, {
					content: raw.content,
					surface: "raw_success",
					passKind: spec.passKind,
					passIndex: spec.passIndex,
					promptAttempt,
					runnerAttempt: raw.runnerAttempt,
					outcome: "parse_failed",
				});
			}
			if (out && evalTraceOn() && !run.runnerOptions.connectionAuth) run.failedRawOutputs.push(out);
			continue;
		}
		// The successful attempt's full transcript (out + raw streams) was
		// already accumulated via onRaw at the runner layer.
		for (const raw of successfulRaws) {
			observeReviewTrace(run.onTrace, {
				content: raw.content,
				surface: "raw_success",
				passKind: spec.passKind,
				passIndex: spec.passIndex,
				promptAttempt,
				runnerAttempt: raw.runnerAttempt,
				outcome: "parsed",
			});
		}
		return {
			value,
			passKind: spec.passKind,
			passIndex: spec.passIndex,
			promptAttempt,
			runnerAttempt: successfulRunnerAttempt,
		};
	}
	attachRunRaws(lastErr, run);
	throw lastErr;
}

function assertUsableReview(review: RawReview, label: string): void {
	if (!review.summary || review.checked.length === 0) {
		throw new Error(
			`${label} produced no summary or checked list (likely malformed output). ${MALFORMED_OUTPUT_NEXT_STEP}`,
		);
	}
}

function parseUsableReview(label: string): (raw: unknown) => RawReview {
	return (raw) => {
		const review = normalizeReview(raw);
		assertUsableReview(review, label);
		return review;
	};
}

// Critic contract is prune-only (prompts/critic.md). Real critics paraphrase
// title/whyItBreaks/suggestedFix and nudge lineEnd/lineStart; those fields
// are not identity. Matching is file + category + nearest unused candidate
// lineStart within ±2. That window absorbs same-call re-anchoring (statement
// vs condition). It is not the adapter's ±10, which exists for CROSS-ROUND
// drift after code moved. An invented finding shares no candidate
// file+category+near-lineStart and still fails closed. Matched content is
// restored from the candidate so paraphrased text cannot reach deriveVerdict;
// only severity and confidence come from the critic. Unknown keys throw from
// parse so runJsonPrompt retries, then fails closed.
//
// Two unused candidates can sit at the SAME distance from the critic's anchor
// (candidates at 50 and 54, critic anchored at 52). Line distance alone then
// says nothing, and picking by array order restores the neighbour's content
// under this finding's severity — real content, real severity, wrong pairing.
// The tie is broken by token overlap on the text the critic paraphrases
// (title + whyItBreaks): paraphrase keeps the domain words, so overlap ranks
// the intended candidate above an unrelated one. Overlap is a TIE-BREAK ONLY.
// Eligibility is still file + category + ±2 and nothing else, so no text
// comparison can reject a finding that the window admits — the exact-field
// key that rejected 92/252 real reviews on 2026-08-22
// (eval/RESULTS_HISTORY.md) cannot come back through this path. Ordering is
// total and deterministic: nearest line, then higher overlap, then first in
// candidate order.
//
// Assignment is a maximum bipartite matching over that eligibility relation,
// NOT first-come consumption. Greedy consumption destroys globally correct
// assignments: candidates at 50 and 54 with critic findings anchored at 52
// then 50 have a complete assignment (52→54, 50→50), but a greedy pass gives
// 50 to the 52-anchored finding and then rejects a real review — a false
// rejection in the seam whose first version already failed a gate at 92/252
// for rejecting real reviews.
//
// Findings are processed in a canonical CONTENT order rather than array
// order, so the assignment is a function of the two finding sets alone:
// permuting the critic's findings cannot change who matches what. Each
// finding first takes its most-preferred free candidate (nearest line, then
// higher overlap, then candidate order — the tie-break above). Only a finding
// that finds nothing free runs Kuhn's augmenting-path search, which may
// displace an incumbent onto its own second choice. That ordering matters:
// augmenting unconditionally would let a finding with no content signal
// displace one that matched its candidate strongly, undoing the tie-break, so
// displacement happens only when the alternative is rejecting the review
// outright — and the displaced finding still lands on a real candidate it was
// eligible for.
//
// Rejection keeps its exact meaning — the throw fires iff no complete
// matching exists, i.e. some critic finding has no candidate under the same
// eligibility relation. Eligibility is untouched, so this only ever accepts
// MORE real critic output, never less; invention still fails closed, and 1:1
// still holds because a candidate is the match of at most one finding.
//
// Cost, for F critic findings and C candidates: O(F·C) eligibility pairs,
// O(F+C) tokenizations (token sets are built once, not per pair), and Kuhn is
// O(F·E) = O(F²·C) worst case. Both are single digits in practice.
//
// Two things this deliberately does NOT do, both repeatedly proposed and both
// rejected on recorded evidence — do not "fix" them without new evidence:
//
//   1. Require the critic to echo an opaque per-candidate identity token, or
//      make a low-overlap match fail closed. Either turns text back into an
//      admission test. The production critic paraphrases, and the exact-field
//      key that did this rejected 92/252 real reviews (36.5%) on 2026-08-22.
//      A rejection here throws away a whole real review; the defect it would
//      buy is mis-ATTRIBUTION between two real candidates, never invention.
//      Wrong trade.
//   2. Withhold the critic's severity unless identity is "verified" by text
//      similarity. Severity correction in both directions is the critic's job
//      (prompts/critic.md; the severity-correction tests). Gating it on a
//      similarity score would make the VERDICT depend on how heavily the
//      critic paraphrased — a silent, unfalsifiable verdict shift, which is
//      strictly worse in this seam than a loud, testable rule. Severity is a
//      channel the critic legitimately owns for a candidate it matched.
//
// What actually bounds the critic is unchanged: content is always restored
// from a real candidate, and the matching is 1:1, so no critic output can add
// a finding that the candidate review did not contain.
//
// Residuals have no file/line/category — the text is the identity. Word-level
// paraphrase is too collision-prone (an invented blocking residual could
// pair with an unrelated candidate and manufacture needs_human). Identity is
// exact text after case-fold and whitespace collapse. Depleting the bag
// still caps copies.

const CRITIC_FINDING_LINE_WINDOW = 2;

function residualSubsetKey(text: string): string {
	return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function bagByKey<T>(
	items: readonly T[],
	keyOf: (item: T) => string,
): Map<string, T[]> {
	const bag = new Map<string, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		const group = bag.get(key);
		if (group) group.push(item);
		else bag.set(key, [item]);
	}
	return bag;
}

function findingTokens(finding: Finding): Set<string> {
	return new Set(
		`${finding.title} ${finding.whyItBreaks}`
			.toLowerCase()
			.split(/[^\p{L}\p{N}]+/u)
			.filter((token) => token.length > 0),
	);
}

// Jaccard overlap. 0 when either side has no tokens, so an empty-text finding
// falls back to candidate order rather than outranking anything.
function tokenOverlap(a: Set<string>, b: Set<string>): number {
	if (a.size === 0 || b.size === 0) return 0;
	let shared = 0;
	for (const token of a) {
		if (b.has(token)) shared++;
	}
	return shared / (a.size + b.size - shared);
}

// Content-derived, so the processing order below cannot depend on where a
// finding sat in the critic's array. Two findings identical in every field are
// interchangeable: whichever takes which candidate, the restored output is the
// same.
function canonicalFindingKey(finding: Finding): string {
	return [
		finding.file,
		finding.category,
		String(finding.lineStart),
		String(finding.lineEnd),
		finding.severity,
		String(finding.confidence),
		finding.title,
		finding.whyItBreaks,
	].join("\u0000");
}

// The eligibility relation — file + category + ±2 lineStart — and nothing
// else. Order within it is preference only: nearest line, then higher token
// overlap, then candidate order.
function eligibleCandidates(
	finding: Finding,
	candidates: readonly Finding[],
	candidateTokens: readonly Set<string>[],
): number[] {
	const criticTokens = findingTokens(finding);
	const eligible: { index: number; delta: number; overlap: number }[] = [];
	for (let i = 0; i < candidates.length; i++) {
		const candidate = candidates[i];
		if (candidate.file !== finding.file) continue;
		if (candidate.category !== finding.category) continue;
		const delta = Math.abs(candidate.lineStart - finding.lineStart);
		if (delta > CRITIC_FINDING_LINE_WINDOW) continue;
		eligible.push({
			index: i,
			delta,
			overlap: tokenOverlap(criticTokens, candidateTokens[i]),
		});
	}
	eligible.sort(
		(a, b) => a.delta - b.delta || b.overlap - a.overlap || a.index - b.index,
	);
	return eligible.map((entry) => entry.index);
}

// Maximum bipartite matching (Kuhn). Returns one candidate index per critic
// finding, or undefined when no complete matching exists — which is exactly
// the old "this finding was not in the candidate review" condition, since a
// finding with no eligible candidate can never be covered.
function matchCriticFindings(
	criticFindings: readonly Finding[],
	candidates: readonly Finding[],
): number[] | undefined {
	const candidateTokens = candidates.map(findingTokens);
	const adjacency = criticFindings.map((finding) =>
		eligibleCandidates(finding, candidates, candidateTokens),
	);
	const order = criticFindings
		.map((finding, index) => ({ index, key: canonicalFindingKey(finding) }))
		.sort((a, b) =>
			a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index,
		)
		.map((entry) => entry.index);

	const ownerOf = new Array<number>(candidates.length).fill(-1);
	const assign = (finding: number, visited: boolean[]): boolean => {
		for (const candidate of adjacency[finding]) {
			if (visited[candidate]) continue;
			visited[candidate] = true;
			const owner = ownerOf[candidate];
			if (owner < 0 || assign(owner, visited)) {
				ownerOf[candidate] = finding;
				return true;
			}
		}
		return false;
	};

	// Phase 1 takes the most-preferred FREE candidate. Augmenting unconditionally
	// would let a finding with no content signal displace one that matched its
	// candidate strongly — undoing the tie-break — so displacement is deferred.
	const unplaced: number[] = [];
	for (const finding of order) {
		const free = adjacency[finding].find(
			(candidate) => ownerOf[candidate] < 0,
		);
		if (free === undefined) unplaced.push(finding);
		else ownerOf[free] = finding;
	}

	// Phase 2 runs only for findings that found nothing free, where the choice
	// is between displacing an incumbent and rejecting the whole review.
	// Augmenting from a greedy initial matching still yields a maximum matching,
	// and Kuhn's invariant holds: a finding that cannot augment now never can,
	// so a failure here means no complete matching exists at all.
	for (const finding of unplaced) {
		if (!assign(finding, new Array<boolean>(candidates.length).fill(false))) {
			return undefined;
		}
	}

	const matched = new Array<number>(criticFindings.length).fill(-1);
	for (let candidate = 0; candidate < ownerOf.length; candidate++) {
		const owner = ownerOf[candidate];
		if (owner >= 0) matched[owner] = candidate;
	}
	return matched;
}

function takeResidual(
	bag: Map<string, ResidualRisk[]>,
	risk: ResidualRisk,
): ResidualRisk | undefined {
	const group = bag.get(residualSubsetKey(risk.text));
	if (!group || group.length === 0) return undefined;
	if (risk.blocks) {
		const index = group.findIndex((candidate) => candidate.blocks);
		if (index < 0) return undefined;
		const [matched] = group.splice(index, 1);
		return matched;
	}
	const nonBlocking = group.findIndex((candidate) => !candidate.blocks);
	const index = nonBlocking >= 0 ? nonBlocking : 0;
	const [matched] = group.splice(index, 1);
	return matched;
}

function assertCriticSubset(
	critic: RawReview,
	candidate: RawReview,
): RawReview {
	const matched = matchCriticFindings(critic.findings, candidate.findings);
	if (!matched) {
		throw new Error(
			"malformed critic output: finding was not in the candidate review",
		);
	}
	const findings: Finding[] = critic.findings.map((finding, index) => ({
		...candidate.findings[matched[index]],
		severity: finding.severity,
		confidence: finding.confidence,
	}));

	const residualBag = bagByKey(candidate.residual_risks, (risk) =>
		residualSubsetKey(risk.text),
	);
	const residual_risks: ResidualRisk[] = [];
	let restoreCandidateResiduals = false;
	for (const risk of critic.residual_risks) {
		const matched = takeResidual(residualBag, risk);
		if (!matched) {
			restoreCandidateResiduals = true;
			break;
		}
		residual_risks.push({
			text: matched.text,
			blocks: risk.blocks,
		});
	}

	return {
		summary: critic.summary,
		findings,
		checked: critic.checked,
		residual_risks: restoreCandidateResiduals
			? candidate.residual_risks
			: residual_risks,
	};
}

function restoreRequiredResiduals(
	current: readonly ResidualRisk[],
	required: readonly ResidualRisk[],
): ResidualRisk[] {
	const restored = [...current];
	const available = bagByKey(restored, (risk) => residualSubsetKey(risk.text));
	for (const risk of required) {
		if (!takeResidual(available, risk)) restored.push(risk);
	}
	return restored;
}

async function runCritic(
	candidate: RawReview,
	patchText: string,
	run: ReviewRun,
): Promise<PromptResult<RawReview>> {
	const { bundle } = run;
	run.onProgress?.({ stage: "critic", findings: candidate.findings.length });
	const criticPrompt = loadPrompt("critic.md")
		.replace("{{FINDINGS}}", () => JSON.stringify(candidate, null, 2))
		.replace("{{PATCH}}", () => run.round?.criticPatch ?? patchText)
		.replace("{{BASE}}", run.round?.mergeBase ?? bundle.baseSha)
		.replace("{{HEAD}}", bundle.headSha);
	const result = await runJsonPrompt(
		{
			label: "critic",
			prompt: criticPrompt,
			passKind: "critic",
			passIndex: 0,
			maxAttempts: 3,
			parse: (raw: unknown) =>
				assertCriticSubset(parseUsableReview("critic")(raw), candidate),
		},
		run,
	);
	return result;
}

function toReviewResult(
	raw: RawReview,
	run: ReviewRun,
	summary = raw.summary,
	candidateFindings?: readonly Finding[],
	coverage?: string,
): ReviewResult {
	const { bundle } = run;
	const verdict = deriveVerdict(raw.findings, raw.residual_risks);
	// Output-side diagnostics: derived at result assembly, never model input.
	const callouts = scopeCallouts(run.round?.prChangedFiles ?? bundle.changedFiles);
	// Only files in the diff: a pointer elsewhere in the repository is not a
	// gap in this review's coverage. An unfinished scan is, since the diff may
	// touch pointers the sandbox never probed.
	const coverageGaps: CoverageGap[] = bundle.changedFiles
		.filter((file) => run.lfs.pointerFiles.has(file.path))
		.map((file) => ({ kind: "lfs_pointer_only", file: file.path }));
	if (run.lfs.scanIncomplete) coverageGaps.push({ kind: "lfs_scan_incomplete" });
	return {
		schemaVersion: REVIEW_RESULT_SCHEMA_VERSION,
		verdict,
		summary,
		findings: raw.findings,
		checked: raw.checked,
		residualRisks: raw.residual_risks,
		baseSha: bundle.baseSha,
		headSha: bundle.headSha,
		...(bundle.reviewTarget ? { reviewTarget: bundle.reviewTarget } : {}),
		...(callouts.length > 0 ? { scopeCallouts: callouts } : {}),
		...(coverageGaps.length > 0 ? { coverageGaps } : {}),
		...(run.stats.length > 0 ? { stats: [...run.stats] } : {}),
		totalDurationMs: Date.now() - run.startedAt,
		...(coverage ? { coverage } : {}),
		...(evalTraceOn() && candidateFindings ? { candidateFindings } : {}),
		...(evalTraceOn() && run.failedRawOutputs.length > 0
			? { failedRawOutputs: [...run.failedRawOutputs] }
			: {}),
		...(evalTraceOn() && run.rawOutputs.length > 0
			? { rawOutputs: [...run.rawOutputs] }
			: {}),
		...(run.traceHealth
			? { traceDeliveryFailed: run.traceHealth.failed }
			: {}),
	};
}

// Isolate review semantics from telemetry faults: observer throws mark
// delivery health failed but never abort the review or add model retries.
function wrapTraceObserver(
	onTrace: ReviewTraceObserver,
	health: TraceDeliveryHealth,
): ReviewTraceObserver {
	return (event) => {
		try {
			const delivery = Promise.resolve(onTrace(event))
				.catch(() => {
					health.failed = true;
				})
				.finally(() => {
					health.pending.delete(delivery);
				});
			health.pending.add(delivery);
		} catch {
			health.failed = true;
		}
	};
}

async function drainTraceDeliveries(
	health: TraceDeliveryHealth | undefined,
): Promise<void> {
	if (!health) return;
	await Promise.all([...health.pending]);
}

// Re-checks the previous round's findings at head. Runs beside the delta
// review; a failure becomes a reason that settlePriors fails closed on.
async function verifyPriors(
	run: ReviewRun,
	priors: readonly PriorFinding[],
	mergeBase: string,
): Promise<VerificationOutcome> {
	const { bundle } = run;
	const prompt = verifyPrompt(bundle.agentsMd, priors, {
		mergeBase,
		previousHead: bundle.baseSha,
		head: bundle.headSha,
	});
	try {
		const res = await runJsonPrompt(
			{
				label: "verify",
				prompt,
				passKind: "review",
				passIndex: 1,
				parse: (raw: unknown) =>
					parseVerification(raw, priors, (file) => lineCountAt(bundle.repoPath, bundle.headSha, file)),
			},
			run,
		);
		await observeCandidateReviewTrace({
			observer: run.onTrace,
			review: res.value.review,
			provenance: res,
		});
		return { ok: true, value: res.value };
	} catch (e) {
		if (isRunnerSafetyError(e)) throw e;
		const failure = findRunnerFailure(e);
		if (failure?.kind === "startup_timeout" || failure?.kind === "startup_failed" || failure?.stage === "session/new") throw e;
		const msg = e instanceof Error ? e.message : String(e);
		return { ok: false, reason: `the re-check failed (${msg.slice(0, 150)})` };
	}
}

// Re-emitted prior findings join the candidates before the critic, like any
// other candidate.
async function withVerification(
	candidate: RawReview,
	verification: Promise<VerificationOutcome> | null,
): Promise<{ readonly review: RawReview; readonly outcome: VerificationOutcome | null }> {
	if (!verification) return { review: candidate, outcome: null };
	const outcome = await verification;
	if (!outcome.ok) return { review: candidate, outcome };
	const checked = outcome.value.review;
	// Re-emitted findings are deduplicated first. The critic keeps at most one
	// finding per candidate, so when the re-check answers two priors with the
	// same finding, only one prior can be settled by it and the other stays
	// unsettled; two copies would let that prior drop out of the state.
	// A delta-review finding that duplicates a re-emitted one (dedup's key)
	// folds into the re-emitted copy at the more severe of the two, so the
	// defect is reported once and settlePriors can link it. The delta review's
	// other findings reach the critic exactly as they would in a full round.
	const reEmitted = dedup(checked.findings);
	const others: Finding[] = [];
	for (const f of candidate.findings) {
		const i = reEmitted.findIndex((r) => dedupKey(r) === dedupKey(f));
		if (i < 0) others.push(f);
		else if (SEV_RANK[f.severity] < SEV_RANK[reEmitted[i].severity]) {
			reEmitted[i] = { ...reEmitted[i], severity: f.severity, confidence: f.confidence };
		}
	}
	return {
		review: {
			summary: candidate.summary,
			findings: [...reEmitted, ...others],
			checked: [...candidate.checked, ...checked.checked.map((item) => `[verify] ${item}`)],
			residual_risks: [...candidate.residual_risks, ...checked.residual_risks],
		},
		outcome,
	};
}

function settleRound(
	final: RawReview,
	run: ReviewRun,
	outcome: VerificationOutcome | null,
): SettledPriors {
	if (!run.round) return { review: final, outcomes: [] };
	// The critic never sees the prior findings, so it cannot judge a blocking
	// residual from the re-check: one it dropped or made non-blocking is restored.
	const required = outcome?.ok
		? outcome.value.review.residual_risks.filter((risk) => risk.blocks)
		: [];
	// A delta round's bundle is the delta's, so these are the paths changed since the previous head.
	const delta = new Set(run.bundle.changedFiles.map((file) => file.path));
	return settlePriors(
		{ ...final, residual_risks: restoreRequiredResiduals(final.residual_risks, required) },
		run.round.priors,
		outcome,
		new Set(run.round.prChangedFiles.map((file) => file.path).filter((file) => !delta.has(file))),
	);
}

// Small PR: one review call over the full diff. The diff goes in as raw text
// between sentinel lines — never inside the JSON bundle, where escaping
// inflates tokens and hurts the model's read of the hunks.
async function reviewSmall(
	run: ReviewRun,
	verification: Promise<VerificationOutcome> | null,
): Promise<RoundResult> {
	const { bundle } = run;
	const { patch, ...meta } = bundle;
	const reviewPrompt = loadPrompt("review.md")
		.replace("{{BUNDLE}}", () => JSON.stringify(meta, null, 2))
		.replace("{{PATCH}}", () => patch);
	run.onProgress?.({ stage: "review", files: bundle.changedFiles.length });
	const candidate = await runJsonPrompt(
		{
			label: "review",
			prompt: reviewPrompt,
			passKind: "review",
			passIndex: 0,
			parse: parseUsableReview("review"),
		},
		run,
	);
	await observeCandidateReviewTrace({
		observer: run.onTrace,
		review: candidate.value,
		provenance: candidate,
	});
	const coverage = `${run.round ? "delta" : "full diff"} reviewed in one pass (${bundle.changedFiles.length} file${bundle.changedFiles.length === 1 ? "" : "s"})`;
	const { review: toCritic, outcome } = await withVerification(candidate.value, verification);
	const critic = await runCritic(toCritic, bundle.patch, run);
	const settled = settleRound(critic.value, run, outcome);
	await observeFinalReviewTrace({
		observer: run.onTrace,
		review: settled.review,
		summary: settled.review.summary,
		provenance: critic,
	});
	return {
		result: toReviewResult(
			settled.review,
			run,
			undefined,
			toCritic.findings,
			coverage,
		),
		outcomes: settled.outcomes,
	};
}

// Large PR: map (blast-radius survey, no diff text) -> deep per hotspot -> merge -> critic.
async function reviewLarge(
	run: ReviewRun,
	verification: Promise<VerificationOutcome> | null,
): Promise<RoundResult> {
	const { bundle } = run;
	const mapBundle = {
		baseSha: bundle.baseSha,
		headSha: bundle.headSha,
		patchStat: bundle.patchStat,
		changedFiles: bundle.changedFiles,
		untrackedSkipped: bundle.untrackedSkipped,
		agentsMd: bundle.agentsMd,
		prMeta: bundle.prMeta,
		focus: bundle.focus,
		deep: bundle.deep,
		...(bundle.round ? { round: bundle.round } : {}),
	};
	const mapPrompt = loadPrompt("map.md").replace("{{BUNDLE}}", () =>
		JSON.stringify(mapBundle, null, 2),
	);
	run.onProgress?.({ stage: "map", files: bundle.changedFiles.length });
	const mapResult = await runJsonPrompt(
		{
			label: "map",
			prompt: mapPrompt,
			passKind: "map",
			passIndex: 0,
			parse: normalizeMap,
		},
		run,
	);
	await observeMapCandidateTrace({
		observer: run.onTrace,
		mapResult: mapResult.value,
		provenance: mapResult,
	});
	const mappedHotspots = changedHotspots(mapResult.value.hotspots, bundle);
	const hotspots = sortByRisk(mappedHotspots).slice(0, MAX_HOTSPOTS);

	// Coverage backstop: any changed file not in a selected hotspot goes into a tail
	// hotspot so it still gets deep-reviewed (never silently skip a changed file).
	const covered = new Set(hotspots.flatMap((h) => h.files));
	const uncovered = bundle.changedFiles
		.map((f) => f.path)
		.filter((p) => !covered.has(p));
	let tailAdded = false;
	if (uncovered.length > 0) {
		tailAdded = true;
		hotspots.push({
			name: "tail-coverage (files not mapped to a surface)",
			files: uncovered,
			why: "coverage backstop: these changed files were not assigned to any surface",
			risk: "low",
			edges: [],
		});
	}
	if (hotspots.length === 0) {
		throw new Error("map pass produced no changed-file hotspots");
	}

	const agents = bundle.agentsMd;
	let deepDone = 0;
	let deepFailed = 0;
	const reportDeep = () =>
		run.onProgress?.({
			stage: "deep",
			done: deepDone,
			failed: deepFailed,
			total: hotspots.length,
			tail: tailAdded,
		});
	const countDeepPass =
		<R extends { readonly ok: boolean }>(
			pass: (h: Hotspot, passIndex: number) => Promise<R>,
		) =>
		async (h: Hotspot, passIndex: number): Promise<R> => {
			const result = await pass(h, passIndex);
			deepDone++;
			if (!result.ok) deepFailed++;
			reportDeep();
			return result;
		};
	reportDeep();
	// mapLimit drains every in-flight deep pass before rethrowing, so the
	// snapshot refresh in the catch below sees transcripts siblings emitted
	// AFTER the first rejection — the per-pass snapshot attached inside
	// runJsonPrompt is stale by then.
	let passes;
	try {
		passes = await mapLimit(
			hotspots,
			deepConcurrency(),
			countDeepPass(async (h, passIndex) => {
				const hotspot = {
					...h,
					...(bundle.untrackedSkipped?.length
						? { untrackedSkipped: bundle.untrackedSkipped }
						: {}),
					...(bundle.round ? { round: bundle.round } : {}),
				};
				const deepPrompt = loadPrompt("deep.md")
					.replace("{{AGENTS}}", () => agents)
					.replace("{{PR_META}}", () =>
						JSON.stringify(bundle.prMeta, null, 2),
					)
					.replace("{{HOTSPOT}}", () => JSON.stringify(hotspot, null, 2))
					.replace("{{FOCUS}}", bundle.focus ?? "(none)")
					.replace("{{BASE}}", bundle.baseSha)
					.replace("{{HEAD}}", bundle.headSha);
				try {
					const res = await runJsonPrompt(
						{
							label: `deep:${h.name}`,
							prompt: deepPrompt,
							passKind: "deep",
							passIndex,
							parse: parseUsableReview(`deep:${h.name}`),
						},
						run,
					);
					await observeCandidateReviewTrace({
						observer: run.onTrace,
						review: res.value,
						provenance: res,
					});
					return {
						ok: true,
						checked: [
							`[${h.name}] ${res.value.summary || "(no summary)"}`,
							...res.value.checked,
						],
						findings: res.value.findings,
						residuals: res.value.residual_risks,
					};
				} catch (e) {
					if (isRunnerSafetyError(e)) throw e;
					const failure = findRunnerFailure(e);
					if (failure?.kind === "startup_timeout" || failure?.kind === "startup_failed" || failure?.stage === "session/new") throw e;
					const msg = e instanceof Error ? e.message : String(e);
					// Swallowed failure; its raw attempts are already in run.failedRawOutputs
					// (runJsonPrompt accumulates every failed parse there for the eval scan).
					return {
						ok: false,
						checked: [
							`[${h.name}] DEEP PASS FAILED: ${msg.slice(0, 200)}`,
						],
						findings: [] as readonly Finding[],
						residuals: [
							{
								text: `deep review of "${h.name}" failed (${msg.slice(0, 150)}); ${h.files.length} file(s) not deep-reviewed`,
								blocks: true,
							},
						] as readonly ResidualRisk[],
					};
				}
			}),
		);
	} catch (err) {
		attachRunRaws(err, run);
		throw err;
	}
	const all = passes.flatMap((p) => p.findings);
	const checked = passes.flatMap((p) => p.checked);
	const residuals = passes.flatMap((p) => p.residuals);

	const merged = dedup(all);
	run.onProgress?.({ stage: "dedup", before: all.length, after: merged.length });
	const candidateMerged: RawReview = {
		summary: mapResult.value.summary,
		findings: merged,
		checked,
		residual_risks: residuals,
	};
	const { review: toCritic, outcome } = await withVerification(candidateMerged, verification);
	const pruned = await runCritic(
		toCritic,
		bundle.patchStat || "(see git diff --stat; repo at HEAD)",
		run,
	);
	const blockingResiduals = residuals.filter((risk) => risk.blocks);
	const settled = settleRound({
		...pruned.value,
		residual_risks: restoreRequiredResiduals(
			pruned.value.residual_risks,
			blockingResiduals,
		),
	}, run, outcome);
	const final = settled.review;
	// Compute coverage from the hotspots whose deep pass actually SUCCEEDED
	// (includes the tail backstop). A failed pass's files were not reviewed —
	// counting them (or their hotspot) would make the coverage line overstate
	// exactly when it matters most; the failure itself is a blocking residual.
	const okHotspots = hotspots.filter((_, i) => passes[i].ok);
	const coveredFileCount = new Set(okHotspots.flatMap((h) => h.files)).size;
	const tailOk = tailAdded && passes[passes.length - 1].ok;
	const coverage = `${coveredFileCount}/${bundle.changedFiles.length} changed files deep-reviewed across ${okHotspots.length} hotspot${okHotspots.length === 1 ? "" : "s"}${tailOk ? ", incl. tail-coverage" : ""}`;
	const summary = `${mapResult.value.summary} — ${pruned.value.summary}`;
	await observeFinalReviewTrace({
		observer: run.onTrace,
		review: final,
		summary,
		provenance: pruned,
	});
	return {
		result: toReviewResult(
			final,
			run,
			summary,
			toCritic.findings,
			coverage,
		),
		outcomes: settled.outcomes,
	};
}

// Docs-only fast path: skip model calls only when every changed file is
// classified "docs" AND is user-facing prose (not model/agent policy
// Markdown). classify.ts rule order already routes workflow yml to
// "workflow", so CI files can never ride this path. Executable files under
// a docs/ directory are not classified "docs" (Markdown extension required).
export function isDocsOnlyFastPath(bundle: Pick<Bundle, "changedFiles">): boolean {
	return (
		bundle.changedFiles.length > 0 &&
		bundle.changedFiles.every(
			(f) => isDocsFastPathEligible(f.surface, f.path),
		) &&
		!envFlagOn("NEEDLEFISH_NO_FAST_PATH")
	);
}

// The two dispatch questions review() asks of a bundle, answered in one place
// so --dry-run can report what a real run would do without duplicating
// thresholds. review() itself consumes this; the private helpers stay the
// only threshold owners. runnerOptions defaults to {} only so the hash-pinned
// study generator eval/tools/deep-concurrency.ts keeps type-checking unchanged.
export function reviewPlan(bundle: Bundle, runnerOptions: RunnerOptions = {}, fastPathAllowed = true): {
	readonly docsOnlyFastPath: boolean;
	readonly largePath: boolean;
	readonly capability: ReturnType<typeof runnerReviewCapability> | {
		readonly runner: null;
		readonly capability: "unresolved";
		readonly detail: string;
	} | null;
} {
	const docsOnlyFastPath = fastPathAllowed && isDocsOnlyFastPath(bundle);
	let capability: ReturnType<typeof reviewPlan>["capability"] = null;
	if (!docsOnlyFastPath) {
		try {
			capability = runnerReviewCapability(resolveRunner(runnerOptions));
		} catch (error) {
			if (!(error instanceof RunnerSelectionError)) throw error;
			capability = { runner: null, capability: "unresolved", detail: error.message };
		}
	}
	// Keep review()'s original evaluation order: the docs-only short-circuit
	// returns before isLarge is ever reached. isLarge parses the
	// NEEDLEFISH_LARGE_* env values, so an invalid value must not fail a
	// docs-only review that would have fast-pathed — and a dry-run must not
	// report a large path that never runs (docs-only + --deep still takes the
	// fast path).
	return {
		docsOnlyFastPath,
		capability,
		largePath: docsOnlyFastPath ? false : bundle.deep || isLarge(bundle),
	};
}

export async function review(
	bundle: Bundle,
	runnerOptions: RunnerOptions = {},
	onTrace?: ReviewTraceObserver,
	onProgress?: ReviewProgressObserver,
): Promise<ReviewResult> {
	return (await runReview(bundle, runnerOptions, onTrace, onProgress)).result;
}

export interface DeltaRound {
	readonly delta: DeltaDiff;
	readonly priors: readonly PriorFinding[];
}

// A delta round skips the model only when no prior finding needs a re-check
// and the whole pull request, like the delta, is docs-only. A full round
// reviews docs changed in a pull request that also changes code, so a delta
// round must too.
export function deltaRoundSkipsModel(pr: Pick<Bundle, "changedFiles">, round: DeltaRound): boolean {
	return round.priors.length === 0 && isDocsOnlyFastPath(pr) && isDocsOnlyFastPath(round.delta);
}

// A follow-up round: the existing pipeline over prevHead..head with the
// round context in the bundle, plus one pass that re-checks every prior
// finding at head. The adapter decides eligibility; pr is the full
// merge-base..head bundle.
export async function reviewDeltaRound(
	pr: Bundle,
	round: DeltaRound,
	runnerOptions: RunnerOptions = {},
	onTrace?: ReviewTraceObserver,
	onProgress?: ReviewProgressObserver,
): Promise<RoundResult> {
	// Decided first: like review(), a round that runs no model never reads the
	// NEEDLEFISH_LARGE_* values, so an invalid one cannot fail it.
	const skipsModel = deltaRoundSkipsModel(pr, round);
	const { result, outcomes } = await runReview(
		deltaBundle(pr, round.delta),
		runnerOptions,
		onTrace,
		onProgress,
		{
			priors: round.priors,
			mergeBase: pr.baseSha,
			// What a full round's critic would get for this PR.
			criticPatch: skipsModel
				? ""
				: pr.deep || isLarge(pr)
					? pr.patchStat || "(see git diff --stat; repo at HEAD)"
					: pr.patch,
			prChangedFiles: pr.changedFiles,
			skipsModel,
		},
	);
	// ReviewResult.baseSha is the merge base, not the round's diff base.
	return { result: { ...result, baseSha: pr.baseSha }, outcomes };
}

async function runReview(
	bundle: Bundle,
	runnerOptions: RunnerOptions,
	onTrace: ReviewTraceObserver | undefined,
	onProgress: ReviewProgressObserver | undefined,
	round?: RoundRun,
): Promise<RoundResult> {
	const startedAt = Date.now();
	const plan = reviewPlan(bundle, runnerOptions, round?.skipsModel ?? true);

	if (plan.docsOnlyFastPath) {
		const paths = bundle.changedFiles.map((f) => f.path).join(", ");
		// Docs-only input produces no callouts today, but compute it the same
		// way so the rule stays uniform if classification changes.
		const callouts = scopeCallouts(round?.prChangedFiles ?? bundle.changedFiles);
		const result: ReviewResult = {
			schemaVersion: REVIEW_RESULT_SCHEMA_VERSION,
			verdict: "pass",
			docsOnlyFastPath: true,
			summary: `Docs-only change (${bundle.changedFiles.length} file(s)); model review skipped.`,
			findings: [],
			checked: [`FAST_PATH docs-only files=[${paths}]`],
			residualRisks: [],
			baseSha: bundle.baseSha,
			headSha: bundle.headSha,
			...(bundle.reviewTarget ? { reviewTarget: bundle.reviewTarget } : {}),
			...(callouts.length > 0 ? { scopeCallouts: callouts } : {}),
			totalDurationMs: Date.now() - startedAt,
		};
		return { result, outcomes: [] };
	}
	if (plan.capability?.capability === "promptOnly" || plan.capability?.capability === "unresolved") {
		throw new Error(plan.capability.detail);
	}

	// Read only past the docs-only short-circuit, for the same reason
	// reviewPlan() defers isLarge(): the fast path runs no model pipeline and
	// never consumes reviewDeadlineMs, so an invalid NEEDLEFISH_REVIEW_TIMEOUT_MS
	// must not turn a docs-only review that would have passed into a throw.
	const reviewTimeout = process.env.NEEDLEFISH_REVIEW_TIMEOUT_MS;
	const reviewDeadlineMs = reviewTimeout
		? performance.now() + parsePositiveInteger(reviewTimeout, "NEEDLEFISH_REVIEW_TIMEOUT_MS")
		: undefined;

	const traceHealth: TraceDeliveryHealth | undefined = onTrace || (runnerOptions.connectionAuth !== undefined && evalTraceOn())
		? { failed: onTrace === undefined, pending: new Set() }
		: undefined;
	const run: ReviewRun = {
		bundle,
		runnerOptions,
		stats: [],
		failedRawOutputs: [],
		rawOutputs: [],
		lfs: { pointerFiles: new Set(), scanIncomplete: false },
		...(onTrace && traceHealth
			? {
					onTrace: wrapTraceObserver(onTrace, traceHealth),
				}
			: {}),
		...(traceHealth ? { traceHealth } : {}),
		...(onProgress ? { onProgress } : {}),
		startedAt,
		...(reviewDeadlineMs === undefined ? {} : { reviewDeadlineMs }),
		...(round ? { round } : {}),
	};
	const verification = round && round.priors.length > 0
		? verifyPriors(run, round.priors, round.mergeBase)
		: null;
	// Awaited before the critic. This handler only keeps an early rejection,
	// while the review pass still runs, from counting as unhandled.
	verification?.catch(() => undefined);
	try {
		const { result, outcomes } = await (plan.largePath
			? reviewLarge(run, verification)
			: reviewSmall(run, verification));
		await drainTraceDeliveries(traceHealth);
		onProgress?.({ stage: "done", durationMs: Date.now() - startedAt });
		return {
			result: traceHealth?.failed
				? { ...result, traceDeliveryFailed: true }
				: result,
			outcomes,
		};
	} catch (err) {
		// Like mapLimit: let an in-flight re-check finish before rethrowing.
		await verification?.catch(() => undefined);
		await drainTraceDeliveries(traceHealth);
		attachRunRaws(err, run);
		throw err;
	}
}
