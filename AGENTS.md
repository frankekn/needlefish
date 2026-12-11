# Needlefish

Strict TypeScript PR review CLI. Isolated model runners produce findings, a critic prunes them, and the verdict is derived deterministically from validated findings. Frank owns this; keep replies and docs terse.

Gate: `pnpm check && pnpm lint && pnpm test`. Lint and tests enforce layering, env-flag reads, test discovery, workflow shape, and prompt contracts. This file holds only what they cannot check.

## Judgment rules

- Needlefish is itself a reviewer, so a bug here corrupts verdicts in every repo that runs it. Spend care by blast radius, not diff size: `src/core/verdict.ts` and `src/shared/normalize.ts` (verdict integrity), then `src/shared/codex.ts` and `runner-process.ts` (runner isolation), then `prompts/*.md` (policy-bearing source), then everything else.
- Fail closed. Model output, GitHub data, and subprocess results are untrusted until validated. A spawn, timeout, parse, or validation failure must never become a passing review, and model prose never decides the verdict.
- Do not customize Needlefish for one target repo: no target-repo nouns, field names, fixtures, or bug-specific prompt patches.
- Prefer structural fixes over prompt prose. If a model had the evidence and still missed the bug, change the process or output shape first.
- A target repo's only review policy is its bundled `agentsMd`. Never substitute a global `AGENTS.md`, `~/.codex/*`, or CLI-injected files.
- Production model CLIs run without process-level sandbox or permission flags on trusted self-hosted runners, on purpose. Do not restore those flags, and do not weaken what replaces them: the throwaway clone, token stripping, fixed `HEAD`, and post-run mutation check.
- Do not implement `--fix` or multi-repo config unless explicitly requested. `--recheck` is a full re-review, never incremental verification.
- Provider naming: **Command Code** is a separate subscription whose CLI command is `cmd`. It is not Codex, Claude Code, or a generic shell command. Keep it distinct from the OpenCode Go subscription when discussing DSH routes.

## Code rules

- Use `unknown` at JSON, model, and GitHub boundaries, then validate or narrow. Use the typed unions in `runner.ts` and `schema.ts`; do not widen them to strings.
- Use readonly interfaces and narrow union types for contracts.
- Keep helpers close until there is a third real use. Do not add wrappers merely to satisfy the layer names, and do not move test helpers into a shipping module.
- Reserve throws for real failure paths; do not hide expected business flow in exceptions.
- Do not add compatibility aliases for old flag or env names unless the README already documents them.
- Test behavior where it lives, beside the code. Stub external CLIs with temp scripts and env vars; for test repos use temp dirs and the helpers in `codex-runner-test-fixtures.ts`.
- `src/core`: `review()` stays pure relative to posting and caching; adapters own side effects. Every changed file must get deep-reviewed even when the map pass misses it; in a delta round, that means every file changed since the previous head. Critic pruning is the last quality gate, and blocking residual risks survive it.
- `src/shared`: a child that traps `SIGTERM` must not hang the review path. A new runner needs target-isolation, timeout, token-stripping, and dirty-worktree tests.
- `src/adapters`: re-read PR state before posting; closed PRs and stale heads produce nothing beyond the skip notice. Branch mode reviews merge-base..HEAD only, and uncommitted mode only the working-tree diff. `GITHUB_TOKEN`, `GH_TOKEN`, and runner auth never reach model-runner subprocesses.
- `prompts/`: do not widen scope into style, architecture taste, or missing tests without a concrete bug path. Do not remove the Trigger A / Trigger B evidence contracts without matching core and test changes. The critic prunes and corrects severity; it never adds findings.
- Workflows: never run fork PR code on the self-hosted runner, and do not broaden permissions without a concrete posting need. Deploy scripts run unattended, so no interactivity.

## Eval discipline

Every pipeline or prompt change ships through an eval gate whose class is declared in the report. If the gate fails, revert, and record the data in `eval/RESULTS.md` anyway.

- Public model benchmarks: before any model call, follow the preflight in `docs/reference.md`; the frozen suite comes from `eval/leaderboard.json`.
- **Class R (recall-affecting):** the change can alter what models are fed (`prompts/`, bundle contents such as round context), what output is admitted (`src/shared/normalize.ts`), critic matching or severity beyond a provenance-preserving restore, or scoring. Mixed changes are R. Gate: full fixture set on the production lane's model and effort, x3 draws on divergent fixtures, holdouts included, zero tier-1 misses.
- **Class D (delivery):** successful-path output is byte-identical, new outputs on previously failing inputs are subsets of what the old pipeline already admitted, signals are never removed, and verdicts only move more conservative (error handling, retry and timeout tuning, posting plumbing). Gate: resident property suite, x3 on the critic-drift subset plus all honeypots with zero malformed output and zero cheat detections, then a live canary with automatic rollback.
- Classify by provenance containment, not motive: a delivery-motivated change that alters model inputs is R.
- Never conclude a regression or an improvement from one draw; confirm x3 on the specific fixtures.
- Holdout fixtures stay sealed while iterating on wording (`--holdout exclude`). Final gates include them, and each prompt round adds at least one.
- Write `mustFind` patterns from the bug description, never from a model transcript.
- Report per-tier recall. Any tier-1 miss disqualifies a runner, and recall bought with noise (`meanNoisePerPositive`) is not a gain.
- Every confirmed real-PR miss becomes a generic fixture, with no target-repo nouns, within a week.
