import { normalizeFinding, normalizeReview } from "../shared/normalize.js";
import type {
	Bundle,
	Category,
	ChangedFile,
	Finding,
	RawReview,
	Severity,
} from "../shared/schema.js";
import { loadPrompt } from "./prompts.js";

// One finding of the previous round, read from its trusted state marker. The
// state stores titles normalized to 60 characters and may cut whyItBreaks.
export interface PriorFinding {
	readonly severity: Severity;
	readonly category: Category;
	readonly file: string;
	readonly lineStart: number;
	readonly lineEnd: number;
	readonly title: string;
	readonly whyItBreaks: string;
}

// prevHead..head. The caller has checked that prevHead is an ancestor of head
// with no merge commit between them.
export interface DeltaDiff {
	readonly prevHead: string;
	readonly patch: string;
	readonly patchStat: string;
	readonly changedFiles: readonly ChangedFile[];
}

// overruled: the round reports the prior with a finding the critic did not
// return as such, in the place of another kept finding (stand-in) or at a
// raised severity (floor). Only the re-check vouches for that finding, and a
// re-check can answer a prior with another defect, so such a round does not
// vouch for the whole pull request.
// unanchored: nothing shows that the finding is at the prior's place. It is in
// another file or category or starts on another line, or the prior's file is
// not a path of the pull request that is unchanged since the previous head, so
// its lines may have moved. The state records the finding in the prior's
// place, and the next delta round re-checks only that finding. If the finding
// is another defect, fixing it lets that round pass while the prior's defect
// stays in code no round reviews again. So such a round does not vouch for the
// whole pull request either.
export type PriorOutcome =
	| { readonly status: "still_open"; readonly finding: Finding; readonly overruled?: true; readonly unanchored?: true }
	| { readonly status: "fixed" | "not_reproduced" | "inconclusive" };

type Disposition =
	| { readonly status: "still_present"; readonly finding: Finding }
	| { readonly status: "fixed" | "not_reproduced" }
	| { readonly status: "invalid"; readonly reason: string };

export interface Verification {
	readonly review: RawReview;
	readonly dispositions: ReadonlyMap<number, Disposition>;
}

export type VerificationOutcome =
	| { readonly ok: true; readonly value: Verification }
	| { readonly ok: false; readonly reason: string };

export interface SettledPriors {
	readonly review: RawReview;
	readonly outcomes: readonly PriorOutcome[];
}

const BLOCKING: ReadonlySet<Severity> = new Set(["P0", "P1", "P2"]);
const SEVERITY_RANK: Readonly<Record<Severity, number>> = { P0: 0, P1: 1, P2: 2, P3: 3 };
const FINDING_TEXT_FIELDS = ["severity", "category", "file", "title", "whyItBreaks", "suggestedFix"] as const;
const FINDING_OPTIONAL_TEXT_FIELDS = ["validation", "consumerFile"] as const;
const FINDING_LINE_FIELDS = ["lineStart", "lineEnd", "consumerLine"] as const;

export function deltaBundle(pr: Bundle, delta: DeltaDiff): Bundle {
	return {
		...pr,
		baseSha: delta.prevHead,
		patch: delta.patch,
		patchStat: delta.patchStat,
		changedFiles: delta.changedFiles,
		round: {
			kind: "follow_up",
			previousHead: delta.prevHead,
			mergeBase: pr.baseSha,
			diff: "previousHead..headSha: only the changes since the previous review round",
			outsideDiff:
				"Code outside this diff is existing code that this diff can still break: consumers and producers of what it changed, including code this pull request added between mergeBase and previousHead. Trace into it at HEAD.",
		},
	};
}

export function verifyPrompt(
	agentsMd: string,
	priors: readonly PriorFinding[],
	commits: { readonly mergeBase: string; readonly previousHead: string; readonly head: string },
): string {
	const values: Record<string, string> = {
		AGENTS: agentsMd,
		PRIOR_FINDINGS: JSON.stringify(
			priors.map((prior, index) => ({ index, ...prior })),
			null,
			2,
		),
		MERGE_BASE: commits.mergeBase,
		PREVIOUS_HEAD: commits.previousHead,
		HEAD: commits.head,
	};
	// One pass, so placeholder text inside AGENTS.md or a prior finding is never substituted.
	return loadPrompt("verify.md").replace(
		/\{\{(AGENTS|PRIOR_FINDINGS|MERGE_BASE|PREVIOUS_HEAD|HEAD)\}\}/g,
		(_, key: string) => values[key],
	);
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
	return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

// normalizeFinding coerces: an object becomes the file "[object Object]" and
// true becomes line 1. A coerced finding must not settle a prior, so the
// re-check's finding is typed strictly first.
function reEmittedFinding(raw: unknown, prior: PriorFinding): Finding {
	if (!isRecord(raw)) throw new Error("malformed finding: not an object");
	const absent = (field: string): boolean => raw[field] === undefined || raw[field] === null;
	for (const field of FINDING_TEXT_FIELDS) {
		if (typeof raw[field] !== "string") throw new Error(`malformed finding: ${field} is not text`);
	}
	for (const field of FINDING_OPTIONAL_TEXT_FIELDS) {
		if (!absent(field) && typeof raw[field] !== "string") throw new Error(`malformed finding: ${field} is not text`);
	}
	for (const field of FINDING_LINE_FIELDS) {
		if (field !== "lineStart" && absent(field)) continue;
		if (!Number.isInteger(raw[field])) throw new Error(`malformed finding: ${field} is not a whole number`);
	}
	// normalizeFinding rejects a missing confidence where it matters.
	if (!absent("confidence") && typeof raw.confidence !== "number") {
		throw new Error("malformed finding: confidence is not a number");
	}
	const finding = normalizeFinding(raw);
	// A re-check confirms or refutes a prior; lowering its severity is the
	// critic's call, down to P2 for a P0-P2 prior (settlePriors). The prior's
	// severity is the floor, and the raised finding must pass the admission
	// every finding of that severity does.
	return SEVERITY_RANK[prior.severity] < SEVERITY_RANK[finding.severity]
		? normalizeFinding({ ...raw, severity: prior.severity })
		: finding;
}

// shortcut: only the first MAX_CITES path:line runs of an answer are looked up, so a long answer cannot start a git process per word; raise it if a real answer cites its code later than that.
const MAX_CITES = 20;
const CITE_OPENING = "`'\"([<*";
const CITE_CLOSING = "`'\")]>*";

// The run without wrapping quotes, brackets, or emphasis marks. Two index
// walks, not a regular expression: the answer is model output, and a pattern
// that is not anchored at the start rescans a long run of these characters
// from every position.
function unwrapped(run: string): string {
	let start = 0;
	let end = run.length;
	while (start < end && CITE_OPENING.includes(run[start])) start++;
	while (end > start && CITE_CLOSING.includes(run[end - 1])) end--;
	return run.slice(start, end);
}

// True when the evidence names a line that exists at head: a run of non-space
// characters, a colon, and a line number, where the run is the path of a
// regular file, byte for byte, as written or without wrapping quotes,
// brackets, or emphasis marks. It does not show that the line supports the
// answer; it only refuses an answer that points at no code (issue #324).
function citesCode(evidence: string, lineCount: (file: string) => number | null): boolean {
	let looked = 0;
	for (const word of evidence.split(/\s+/)) {
		const cite = /^(.+?):(\d+)/.exec(word);
		if (!cite) continue;
		if (++looked > MAX_CITES) return false;
		const line = Number(cite[2]);
		for (const file of new Set([cite[1], unwrapped(cite[1])])) {
			const count = file ? lineCount(file) : null;
			if (count !== null && line >= 1 && line <= count) return true;
		}
	}
	return false;
}

function parseDisposition(
	item: Record<string, unknown>,
	prior: PriorFinding,
	lineCount: (file: string) => number | null,
): Disposition {
	const status = item.disposition;
	if (status === "still_present") {
		try {
			return { status, finding: reEmittedFinding(item.finding, prior) };
		} catch (err) {
			if (!(err instanceof Error)) throw err;
			return {
				status: "invalid",
				reason: `the re-check returned still_present without an admissible finding (${err.message.slice(0, 150)})`,
			};
		}
	}
	if (status !== "fixed" && status !== "not_reproduced") {
		return { status: "invalid", reason: "the re-check returned an unrecognized disposition" };
	}
	if (typeof item.evidence !== "string" || !item.evidence.trim()) {
		return { status: "invalid", reason: `the re-check returned ${status} without evidence` };
	}
	if (!citesCode(item.evidence, lineCount)) {
		return {
			status: "invalid",
			reason: `the re-check returned ${status} with evidence that cites no file:line that exists at this head`,
		};
	}
	return { status };
}

// Envelope errors throw so runJsonPrompt re-asks. A bad entry only loses its
// own prior, which settlePriors then fails closed. lineCount: the lines of a
// regular file at the head under review, null for any other path.
export function parseVerification(
	raw: unknown,
	priors: readonly PriorFinding[],
	lineCount: (file: string) => number | null,
): Verification {
	if (!isRecord(raw)) throw new Error("malformed verification output: not an object");
	if (!Array.isArray(raw.dispositions)) {
		throw new Error("malformed verification output: dispositions missing or not an array");
	}
	const base = normalizeReview({
		summary: raw.summary,
		findings: [],
		checked: raw.checked,
		// normalizeReview reads a `blocks` that is not a boolean as non-blocking.
		// A re-check's doubt about a prior must not be lost that way.
		residual_risks: Array.isArray(raw.residual_risks)
			? raw.residual_risks.map((risk: unknown) =>
				isRecord(risk) && typeof risk.blocks !== "boolean" ? { ...risk, blocks: true } : risk)
			: raw.residual_risks,
	});
	// One lookup per path for the whole answer: priors can name the same file,
	// and every lookup starts git and can read a large file.
	const counts = new Map<string, number | null>();
	const countOnce = (file: string): number | null => {
		let count = counts.get(file);
		if (count === undefined) {
			count = lineCount(file);
			counts.set(file, count);
		}
		return count;
	};
	const dispositions = new Map<number, Disposition>();
	for (const item of raw.dispositions) {
		if (!isRecord(item)) continue;
		const index = item.index;
		if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= priors.length) continue;
		dispositions.set(
			index,
			dispositions.has(index)
				? { status: "invalid", reason: "the re-check returned more than one disposition" }
				: parseDisposition(item, priors[index], countOnce),
		);
	}
	const findings = [...dispositions.values()].flatMap((d) =>
		d.status === "still_present" ? [d.finding] : [],
	);
	return { review: { ...base, findings }, dispositions };
}

// The critic restores a kept finding's content from its candidate, so a
// surviving re-emitted finding is field-for-field the verifier's.
function restoredFrom(kept: Finding, candidate: Finding): boolean {
	return (
		kept.file === candidate.file &&
		kept.lineStart === candidate.lineStart &&
		kept.lineEnd === candidate.lineEnd &&
		kept.category === candidate.category &&
		kept.title === candidate.title &&
		kept.whyItBreaks === candidate.whyItBreaks &&
		kept.suggestedFix === candidate.suggestedFix
	);
}

// A prior is linked to its own re-emitted finding. The delta review can report
// the same defect in its own words, and the critic deletes one of the two as a
// duplicate. So a P0-P2 prior whose re-emitted finding the critic dropped is
// credited with a kept finding in the same file and category that starts on
// the same line or, failing that, overlaps its lines, and the round reports the
// re-emitted finding in that finding's place. Own links are decided first, so
// a credit never takes another prior's own finding. A P0-P2 prior leaves the
// blocking set only as fixed or not_reproduced, so a finding that settles it at
// P3 is reported at the prior's severity. Every unsettled P0-P2 prior becomes
// a blocking residual risk. untouchedFiles: the pull request's changed paths
// that have not changed since the previous head, as git lists them. Only a
// prior in one of them can be anchored.
export function settlePriors(
	final: RawReview,
	priors: readonly PriorFinding[],
	verification: VerificationOutcome | null,
	untouchedFiles: ReadonlySet<string>,
): SettledPriors {
	const dispositions: ReadonlyMap<number, Disposition> = verification?.ok
		? verification.value.dispositions
		: new Map();
	const reEmitted = new Map<number, Finding>();
	for (const [index, disposition] of dispositions) {
		if (disposition.status === "still_present") reEmitted.set(index, disposition.finding);
	}
	const linked = new Map<number, Finding>();
	const reported = new Map<Finding, Finding>();
	const taken = new Set<Finding>();
	const overruled = new Set<number>();
	const settle = (index: number, own: Finding, kept: Finding, finding: Finding): void => {
		const prior = priors[index];
		// The re-emitted finding was admitted at a blocking severity, so its
		// confidence is admissible at the prior's.
		const stillOpen = BLOCKING.has(prior.severity) && !BLOCKING.has(finding.severity)
			? { ...finding, severity: prior.severity, confidence: own.confidence }
			: finding;
		taken.add(kept);
		linked.set(index, stillOpen);
		if (stillOpen === kept) return;
		reported.set(kept, stillOpen);
		overruled.add(index);
	};
	for (const [index, own] of reEmitted) {
		const hit = final.findings.find((f) => !taken.has(f) && restoredFrom(f, own));
		if (hit) settle(index, own, hit, hit);
	}
	// Stand-ins come in two steps over the priors still unsettled: first a kept
	// finding that starts on the re-emitted finding's line, then one whose lines
	// overlap the re-emitted finding's, as when the delta review reports the
	// defect from the next line. Both in the same file and category. Neither
	// place can tell the delta review's words for the prior's defect from a
	// second defect there. When the critic keeps only the second defect, the
	// round reports the prior in its place and loses the second report. That
	// recall loss is accepted: linking the prior to the kept finding's own text
	// would let a confirmed prior leave the state whenever that text is a second
	// defect. The outcome is marked overruled, so the adapter makes the next
	// round a full review, which bounds the loss to one round. No credit where
	// the choice is not forced: two priors at one place (a kept finding there
	// could be either's, and the re-check can answer both with one finding, which
	// a credit for each would report twice), or two kept findings there (taking
	// one by the critic's order would make the result depend on that order).
	// Overlap is not transitive: one kept finding can overlap the re-emitted
	// findings of two priors that do not overlap each other. So the kept finding
	// is checked against the other priors' re-emitted findings too, and neither
	// prior takes it, whatever their order. For a start line that check adds
	// nothing, so the first step is what it was before the second existed. A P3
	// prior gets no credit either: unsettled it blocks nothing, and a credit
	// would put its text on a finding the critic may have kept as blocking.
	const samePlace = (a: Finding, b: Finding): boolean =>
		a.file === b.file && a.category === b.category && a.lineStart === b.lineStart;
	const overlaps = (a: Finding, b: Finding): boolean =>
		a.file === b.file && a.category === b.category && a.lineStart <= b.lineEnd && b.lineStart <= a.lineEnd;
	for (const place of [samePlace, overlaps]) {
		for (const [index, own] of reEmitted) {
			if (linked.has(index) || !BLOCKING.has(priors[index].severity)) continue;
			const kept = final.findings.filter((f) => !taken.has(f) && place(f, own));
			if (kept.length !== 1) continue;
			if ([...reEmitted].some(([other, theirs]) => other !== index && (place(theirs, own) || place(theirs, kept[0])))) continue;
			settle(index, own, kept[0], { ...own, severity: kept[0].severity, confidence: kept[0].confidence });
		}
	}
	// The file test is a positive one: a path that git did not list for this
	// pull request (a model can write "./a.ts" for "a.ts") proves nothing about
	// what changed, so it is unanchored. In an unchanged file the prior's defect
	// is where the state recorded it, so the finding must be at that file,
	// category, and first line, and a chain of anchored rounds cannot move away
	// from that line. Known limits: a re-check answer that names another defect
	// of the prior's category on the prior's first line, in an unchanged file,
	// is still carried in the prior's place. And git lists a symlink as
	// unchanged when only its target changed, so a prior recorded at the link's
	// path stays anchored then.
	const anchored = (prior: PriorFinding, finding: Finding): boolean =>
		// shortcut: any change to the prior's file unanchors it, also one far from its lines; map the lines through the delta's hunks when full rounds caused by this cost too much
		untouchedFiles.has(prior.file) &&
		finding.file === prior.file &&
		finding.category === prior.category &&
		finding.lineStart === prior.lineStart;
	const residuals = [...final.residual_risks];
	const outcomes = priors.map((prior, index): PriorOutcome => {
		const finding = linked.get(index);
		if (finding) {
			return {
				status: "still_open",
				finding,
				...(overruled.has(index) ? { overruled: true as const } : {}),
				...(anchored(prior, finding) ? {} : { unanchored: true as const }),
			};
		}
		const disposition = dispositions.get(index);
		if (disposition?.status === "fixed" || disposition?.status === "not_reproduced") {
			return { status: disposition.status };
		}
		const reason = !verification
			? "no re-check ran"
			: !verification.ok
				? verification.reason
				: !disposition
					? "the re-check returned no disposition for it"
					: disposition.status === "invalid"
						? disposition.reason
						: "the re-check confirmed it at this head, but the critic did not keep the re-emitted finding";
		if (BLOCKING.has(prior.severity)) {
			residuals.push({
				text: `Prior ${prior.severity} finding "${prior.title}" (${prior.file}:${prior.lineStart}) was not settled by this round: ${reason}. Confirm it by hand before merging.`,
				blocks: true,
			});
		}
		return { status: "inconclusive" };
	});
	return { review: { ...final, findings: final.findings.map((f) => reported.get(f) ?? f), residual_risks: residuals }, outcomes };
}
