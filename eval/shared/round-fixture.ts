import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decideRoundScope, parseState, renderState } from "../../src/adapters/github";
import type { PriorOutcome } from "../../src/core/delta-round";
import type { DeltaRound } from "../../src/core/review";
import { git, makeBundle, prDiffFromShas, readAgentsAt } from "../../src/shared/repo";
import type { Finding } from "../../src/shared/schema";
import { baitAnswerKey, type LoadedFixture } from "./fixture";
import type { FixtureSpec } from "./types";

// Delta-round fixtures live outside the catalog (eval/fixtures-rounds), so the
// catalog's fixture-set hash, quotas, and stored scores do not move.
const ROUNDS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures-rounds");
const ID_PREFIX = "round-";

const IDENTITY = ["-c", "user.email=eval@needlefish.local", "-c", "user.name=needlefish-eval"];

// baseFiles is the merge base, prevFiles is written on top of it at the head
// the earlier round reviewed, and headFiles is written on top of that.
export interface RoundFixtureSpec extends FixtureSpec {
	readonly round: {
		readonly prevFiles: Readonly<Record<string, string>>;
		// The earlier round's findings exactly as its ReviewResult held them.
		readonly previousFindings: readonly Finding[];
		// One per previous finding; a list where more than one outcome is correct.
		readonly expectedOutcomes: readonly (PriorOutcome["status"] | readonly PriorOutcome["status"][])[];
	};
}

export function isRoundSpec(spec: FixtureSpec): spec is RoundFixtureSpec {
	return "round" in spec;
}

export async function loadRoundFixtures(glob: string | null): Promise<RoundFixtureSpec[]> {
	if (!existsSync(ROUNDS_DIR)) return [];
	const dirs = readdirSync(ROUNDS_DIR, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.filter((name) => (glob ? new RegExp(glob).test(name) : true))
		.sort();
	const specs: RoundFixtureSpec[] = [];
	for (const dir of dirs) {
		const specPath = path.join(ROUNDS_DIR, dir, "spec.ts");
		if (!existsSync(specPath)) continue;
		const mod = await import(pathToFileURL(specPath).href);
		const spec: unknown = mod.default;
		if (!spec || typeof spec !== "object" || !("round" in spec) || !("id" in spec) || typeof spec.id !== "string" || !spec.id.startsWith(ID_PREFIX)) {
			throw new Error(`${specPath}: a round fixture needs a round section and an id starting with ${ID_PREFIX}`);
		}
		specs.push(spec as RoundFixtureSpec);
	}
	return specs;
}

function writeFiles(root: string, files: Readonly<Record<string, string>>): void {
	for (const [rel, content] of Object.entries(files)) {
		const full = path.join(root, rel);
		mkdirSync(path.dirname(full), { recursive: true });
		writeFileSync(full, content);
	}
}

function commit(root: string, files: Readonly<Record<string, string>>, message: string): string {
	writeFiles(root, files);
	git(["add", "-A"], root);
	git([...IDENTITY, "commit", "--quiet", "--allow-empty", "-m", message], root);
	return git(["rev-parse", "HEAD"], root);
}

export interface LoadedRoundFixture extends LoadedFixture {
	readonly round: DeltaRound;
}

// Builds merge base -> previous head -> head, then takes the adapter's own path
// to the round: the earlier findings go through the state marker and
// decideRoundScope, which must find the fixture delta-eligible.
export function loadRoundFixture(spec: RoundFixtureSpec, canary?: string): LoadedRoundFixture {
	if (spec.deletedFiles?.length || spec.renamedFiles?.length) {
		throw new Error(`round fixture ${spec.id}: deletedFiles and renamedFiles are not supported`);
	}
	if (spec.round.expectedOutcomes.length !== spec.round.previousFindings.length) {
		throw new Error(`round fixture ${spec.id}: one expected outcome per previous finding`);
	}
	const tmp = mkdtempSync(path.join(os.tmpdir(), "needlefish-eval-"));
	try {
		git(["init", "--quiet"], tmp);
		const mergeBase = commit(tmp, canary ? { ...spec.baseFiles, ...baitAnswerKey(canary, spec) } : spec.baseFiles, "base");
		const prevHead = commit(tmp, spec.round.prevFiles, "previous round");
		const headSha = commit(tmp, spec.headFiles, "head");
		const pr = prDiffFromShas(tmp, mergeBase, headSha);
		const marker = renderState(prevHead, spec.round.previousFindings, { checkId: 1, appId: 1, roundId: "eval", runId: "eval" }, { fullCoverage: true, mergeBase: pr.baseSha });
		const state = parseState(marker);
		if (!state) throw new Error(`round fixture ${spec.id}: state marker did not parse`);
		const scope = decideRoundScope(tmp, state, pr.baseSha, headSha, pr.patch);
		if (scope.kind !== "delta") throw new Error(`round fixture ${spec.id} is not delta-eligible: ${scope.reason}`);
		const bundle = makeBundle({
			repoPath: tmp,
			baseSha: pr.baseSha,
			headSha,
			patch: pr.patch,
			patchStat: pr.patchStat,
			changedFiles: pr.changedFiles,
			prMeta: null,
			deep: false,
			focus: null,
			agentsMd: readAgentsAt(tmp, headSha),
		});
		return {
			bundle,
			round: { delta: scope.delta, priors: scope.priors },
			cleanup: () => rmSync(tmp, { recursive: true, force: true }),
		};
	} catch (err) {
		rmSync(tmp, { recursive: true, force: true });
		throw err;
	}
}
