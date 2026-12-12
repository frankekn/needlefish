# Changelog

## 0.4.13 — 2026-12-12

- GitHub: delta-scoped later rounds, off by default. With
  `NEEDLEFISH_DELTA_ROUNDS=1` (composite action: `delta_rounds: true`), a
  later round reviews only the changes since the previous reviewed head and
  re-checks each prior finding at the new head. A first review, `--recheck`,
  a rebase or force-push, a merge commit, a changed merge base, a large
  delta, and any doubt give a full round. A prior is cleared only by a
  re-check answer that cites a `path:line` that exists at the head; a
  blocking prior that the re-check cannot settle gives `needs_human` and a
  full next round. With the variable unset, reviews and the state marker are
  unchanged. See "Delta-scoped later rounds" in `docs/reference.md`
  (#323, #329, #331, #332, Class R).

## 0.4.12 — 2026-12-08

- Runner output: a JSON answer whose strings quote a code-fence delimiter is
  no longer cut at that delimiter. A fenced JSON answer now ends at the first
  delimiter after the object closes, so the review pass completes instead of
  failing with invalid or ambiguous JSON. Output that 0.4.11 accepted parses
  to the same value (#319, #320).

## 0.4.11 — 2026-11-22

- GitHub: scope automatic reconciliation retries to the active PR head and
  count each workflow receipt once. Explicit `recheck` rounds remain a reset
  boundary, and superseded checks finish as `cancelled` (#308).

- Review delivery: `needs_human` now fails the existing `Needlefish` check
  and states that review is incomplete or human confirmation is required.
  Local, PR, JSON, and cached commands exit 1 for non-pass verdicts. Upgrade
  scripts that previously accepted incomplete reviews. Verdict rules and
  superseded checks are unchanged. After upgrading, manually re-run open PRs
  with legacy neutral `needs_human` checks. Reconciliation cancels legacy
  neutral checks on the active head when that workflow runs, except for
  author-trust skips (#145, Class R).

- Doctor: hard-stop runner status probes at their 10-second timeout and
  clean up their remaining POSIX process group. Interrupted diagnostics use
  the shared runner lifecycle to stop probes and remove their temporary directory.

- Local: resolve nested invocations to the repository root for diffs, policy,
  sandbox cloning, and cache placement.
- Runner: expose executable `WORKING` and unborn `EMPTY` sandbox refs and pin
  working patches to their captured baseline without changing result labels.
- Review: reject tool-less `openai` HTTP model reviews, including the small-diff
  critic, before any request. Dry-run and doctor share the capability decision.
  Docs-only skips remain supported; ACP repository capability stays unknown.
- GitHub: advance provider fallback only on structured execution outcomes,
  never finding prose or a blocking verdict; preserve typed transport failures.
- GitHub: write dedupe receipts after delivery and require a completed verdict
  check before skipping, so old failed or superseded deliveries can recover.
- Runner: remove owned readonly cache trees without following symlinks;
  unrecoverable cleanup warns without discarding valid output or retrying the
  model, and one failed removal no longer aborts startup reaping.

## 0.4.10 — 2026-10-02

- Prompts: the critic no longer deletes a contract-drift finding when a
  rename, doc, or type change newly promises a behavior over an unchanged
  body. Its exception now matches `review.md` Trigger C: substitute an input
  the promise excludes and check the HEAD output (#205, Class R; prompt hash
  `c59d803f0d0dc476`).
- Review: Needlefish's own PR posts (round comments, error comments, inline
  findings, review bodies with the state marker) are no longer fed back to the
  model on re-review, `pr`, or `explain`. Only bot-typed posts are dropped;
  human comments that quote them are kept (#202).
- GitHub: a SIGINT/SIGTERM during a review completes the owned `Needlefish`
  check as `Needlefish: review terminated` (or neutral `superseded` on a stale
  head) instead of leaving it in progress. `review.yml` treats that title as
  an infra failure and re-dispatches (#198).
- GitHub: an unmatched prior finding is never called resolved. Labels are now
  `🔍 not re-found (code changed)`, `🔁 not re-found (code unchanged)`, and
  `❔ undetermined`; a round with a blocking residual marks every dropped
  prior finding undetermined (#195).
- Review: changed files reviewed only as Git LFS pointers are listed as a
  non-blocking coverage gap (`coverageGaps` in `--json`) (#199).
- CLI: `needlefish doctor` checks Node, runner, login, repo, and base; runner
  failures end with one concrete next step (#200). Interactive terminals show
  one stderr line per review stage (#196). `schemas/review-result.v1.schema.json`
  publishes the `--json` shape (#197).
- Release: tag pushes also publish to npm via trusted publishing (#192).
- Eval: reports record candidate (pre-critic) scores and critic time share
  (#189); `eval/tools/adoption.ts` reports real-PR finding adoption (#194);
  `eval/calibrate.ts` adds difficulty calibration and core acceptance (#205).

## 0.4.9 — 2026-09-28

- Runners: the per-call timeout now defaults to 20 minutes (1,200,000 ms)
  for every runner, the value only the Terra xhigh workflow lane had. Deep
  passes on large PRs with DeepSeek V4.1 Flash were timing out at 10 minutes
  and reporting `needs_human` with files left unreviewed.
  `NEEDLEFISH_TIMEOUT_MS` / `CODEX_TIMEOUT_MS` still override, and the
  whole-review deadline still caps a run.
- Docs: `src/adapters/AGENTS.md` now matches local mode (a dirty worktree
  reviews uncommitted changes by default); the critic matching key uses a
  `"\u0000"` escape instead of a literal NUL byte. Eval records the 90-fixture
  baseline and the large-path measurements.

## 0.4.8 — 2026-09-28

- GitHub: review only PRs whose author is an OWNER, MEMBER, or COLLABORATOR
  that is not a bot. Other PRs get one neutral `Needlefish: skipped (author
  not trusted)` check and no model run. GitHub mode enforces this itself, so
  it applies to consumer workflows that call the installed binary;
  `review.yml` and `action.yml` also gate before checkout. A maintainer
  overrides with `allow_untrusted_author: true` (workflows) or
  `NEEDLEFISH_ALLOW_UNTRUSTED_AUTHOR=1`. An unreadable author fails the run
  instead of skipping.
- GitHub: every outbound text (reviews, comments, check runs, labels, the
  explain comment, stdout, and error messages) is screened. A verbatim
  credential value from the run's environment withholds the post and fails
  the check; credential-shaped strings are replaced with `[redacted]`.
  Clean output is byte-identical.
- GitHub: a re-review no longer reports a dropped finding as resolved when
  its code did not change. Dropped findings are classified against the diff
  from the previous reviewed head: `✅ resolved` (its lines changed),
  `🔁 not reproduced (code unchanged)`, or `❔ undetermined` (previous head
  unavailable).
- Eval: two 27-file fixtures exercise the large-PR path (map, deep, tail
  coverage, critic); the full-set fixture hash is now `061a10be844a98ae`.

## 0.4.7 — 2026-09-27

- GitHub: bound the check-run summary by UTF-8 bytes, the unit GitHub enforces
  (65,535), instead of posting the whole review there. An oversized summary is
  truncated on a code-point boundary with the full-review link first, so a
  finished review with a long Chinese summary no longer fails with HTTP 422
  and is no longer reported as "FAILED TO RUN". Summaries that fit are
  unchanged.
- Prompts: review, deep and critic share one finding admission contract
  (`prompts/finding-contract.md`): P0/P1/P2 findings require confidence
  >= 0.70, matching what the normalizer already enforced. Deep passes no
  longer lose coverage to blocking findings the normalizer rejected as
  malformed.
- Workflow: the provider fallback chain advances only when needlefish's own
  terminal `needlefish review failed:` stderr line names an infra cause (an
  allowlisted `likely cause:` token, HTTP 429/5xx, or a timeout or connection
  error), so a completed review that merely discusses rate limits or quotas no
  longer switches provider.
- Runners: an attempt that exhausts its per-attempt timeout is no longer
  retried, so a stuck upstream costs one timeout instead of two (about 20
  minutes per deep pass at the default). An opencode idle stall is still
  retried. The openai HTTP runner now aborts with the same typed timeout, so
  its deadline is covered too and its error reads `spawn openai ETIMEDOUT`
  instead of `This operation was aborted`.
- GitHub: let self-hosted operators track the current Codex CLI instead of
  enforcing the historical `0.153.4` fleet pin.
- GitHub: the hosted action now installs the latest release of the selected
  runner CLI (Codex, Claude, OpenCode, pi) instead of a per-runner pin; set
  `runner_version` to pin one. OpenCode moves to the v2 package
  `@opencode/cli`, and pi moves to `@earendil-works/pi-coding-agent`. The
  previous `@mariozechner/pi` package installs its bin as `pi-pods`, so the
  action's `pi` invocation could never resolve; the successor package from the
  same author ships a `pi` bin. Verified on 0.86.1 that the runner's contract
  still holds: `pi -p --no-session --mode text --provider <name> --model <id>
  --thinking <level>` with the prompt on stdin.
- Runner: support the opencode v2 CLI contract (`--standalone`, variant in the
  model string as `provider/model#variant`); reject an opencode effort with no
  model instead of silently dropping it, and accept `default` as an attestable
  model-default effort.
- Runner: classify proxied quota and rate-limit failures (`429`,
  `model_cooldown`, `insufficient_quota`) as infra causes so a fallback chain
  can act on them, and check those explicit signals before the loose `40x`
  heuristic. Unparseable output advances the chain only when the upstream never
  delivered a complete response (empty, truncated, or an HTML error page); a
  response that arrived whole but broke the JSON contract does not, because
  switching provider would only reproduce it.
- ACP: retain validated prompt token usage in review stats and render it with
  each measured call.

## 0.4.6 — 2026-09-14

- Runner: restore the optional `onStderr` callback on `runManagedRunnerProcess`.
  It shipped publicly through v0.4.1 and was removed in v0.4.3 as unused runner
  state, which is a breaking change for consumers deep-importing
  `needlefish/dist/shared/runner-process.js` (the package ships `dist` and
  declares no `exports` gate). Restored before the removal reached npm (#122).
- Core: parse `NEEDLEFISH_REVIEW_TIMEOUT_MS` only past the docs-only fast path,
  so an invalid value no longer throws on a docs-only change that would
  otherwise pass. The docs-only test now pins both that env and
  `NEEDLEFISH_LARGE_*` (#138).
- Docs: the benchmark's `Deployed` marker no longer claims to be what the hosted
  action and reusable workflow run by default — both default to `gpt-5.6-terra`,
  and a self-managed runner bundle can pin a different lane again (#139).

## 0.4.5 — 2026-09-13

- Runner: `NEEDLEFISH_REVIEW_TIMEOUT_MS` sets one monotonic deadline shared by
  every map/review, deep, critic, JSON-repair and process retry; each runner
  attempt is capped by the smaller of its per-attempt timeout and the remaining
  time, and expiry fails closed. Explicit `CODEX_SERVICE_TIER` now also reaches
  proxy (private gateway) invocations. This is the self-managed runner patch that has
  run in production since 2026-09-10, merged upstream (#124).

## 0.4.4 — 2026-09-13

- GitHub: complete the pending `Needlefish` check when `review()` errors on a
  stale head or a closed PR — the check is now PATCHed to `neutral`
  ("Needlefish: superseded" with the `reason=` token) and the skip line is
  emitted, instead of hanging `in_progress` forever. Timeline comments stay
  suppressed for the stale head; the stderr line and exit code 1 are
  unchanged. (#131)
- GitHub: retry idempotent posting calls (review PUT, check-run PATCH) up to
  3 attempts with real backoff when the gh error reports a 5xx, so a
  transient GitHub error can no longer turn a completed review into a red
  "review failed" check. POSTs (review create, check-run create, issue
  comments, labels) are never retried — a 5xx can arrive after GitHub already
  stored the write — and neither are 4xx errors, read/dedupe paths, or the
  model runner. Tunable via `NEEDLEFISH_GH_POST_RETRY_MS`.

- Local: `needlefish --dry-run` (and `needlefish pr <n> --dry-run`) collects
  the review bundle and prints a redacted summary — mode, base/head SHAs,
  changed files with surfaces, patch size, and the docs-only/large-path
  answers `review()` would apply — without invoking a model runner or writing
  `last-review.json`. `--dry-run --print-bundle` prints the full bundle JSON
  (whole diff plus `AGENTS.md` policy text) (#125).
- GitHub: the review body and check-run summary now state the reviewed range
  (`Review target: PR #<n> <merge-base>..<head>`), and `ReviewResult` JSON
  carries `prNumber` plus `prBaseSha` — the PR base tip, kept separate from
  `baseSha`, which remains the merge base. `needlefish pr` results carry the
  same fields (#125).
- GitHub: skipped reviews now print a machine-readable
  `needlefish-skip {"reason":"closed_pr"|"stale_head"|"same_head","prNumber":<n>,"headSha":"<sha>"}`
  line to stdout, and the superseded check-run summary carries the matching
  `reason=` token. Existing prose notices are unchanged (#125).
- Review: `ReviewResult` gains optional `scopeCallouts` — non-blocking
  callouts naming dependency/schema/workflow/config/public-api files present
  in the diff, rendered as a "Human callouts (non-blocking)" bullet section
  in every `renderMarkdown` surface. Computed at result assembly only; model
  input and verdict derivation are unchanged (#125).
- CLI: add `render` and `verdict` cached-result diagnostics — re-render a
  `last-review.json` through the same `renderMarkdown` used for stdout, PR
  bodies, and check summaries, and recompute its verdict through
  `deriveVerdict` (prints stored vs derived, exits 1 on drift). Cached files
  parse through the new `parseReviewResult` boundary in `src/shared/`, which
  reuses `normalizeFinding` and validates optional `ReviewResult` fields by
  type when present.
- GitHub: retire the scheduled `needlefish-weekly-eval` workflow. It ran the
  full fixture set through the runner host's direct Codex subscription, which
  is exhausted until 2026-10-05, and had failed on 2026-08-30 and 2026-09-06.
  Lane qualification is done by the explicit Class R gates recorded in
  `eval/RESULTS.md`; the weekly reports under `eval/results/weekly/` and
  `eval/weekly-compare.ts` stay as history and a reusable comparator.

## 0.4.3 — 2026-09-07

- GitHub: select Codex `gpt-5.6-terra` at `high` effort as the default hosted
  review, self-hosted review, and weekly-eval lane. Under the current scorer
  and 87-fixture set, Terra xhigh misses Tier-1 draws in its full report and
  sits above the 0.12 positive-noise gate; Terra high passes both gates with
  100% Tier-1 recall. Grok 4.6 ranks first and stays a candidate pending
  runner credentials and a live canary.
- GitHub: pin the Codex CLI fleet contract to `0.153.4` in the composite
  action, the reusable workflow's version check, and the runner install
  docs, so production runs the harness the 0.4.3 qualification reports were
  taken on.
- Eval: re-run all seven published lanes at the final scorer
  (`8bbc6152d8b45a43`) and fixture set (`e9923bbc7753a04a`), regenerate the
  leaderboard and benchmark page from those reports, and drop every legacy
  config-identity exception from the manifest.
- Eval: structured facts may be satisfied across different anchored findings
  (#105); tier-1 and real-PR oracles gain description-derived alternatives
  bound to actor, source, and direction.
- Review: fix trace provenance so an observer can no longer mutate map, review,
  or critic values through the emitted event; keep blank lines when counting
  head-file lines for GitHub suggestion validation; keep historical
  conclusions out of generated eval reports.
- GitHub: the review workflow falls back to the `CODEX_PROXY_BASE_URL`
  repository variable when the `codex_proxy_base_url` input is absent, so
  `pull_request` events can use the proxy route instead of failing closed when
  only the secret is set.
- GitHub: the reconcile job now reads check-runs with `filter=all`, so its
  two-infra-failure retry cap can actually trip, and detects an active review
  for the same PR by workflow file and the PR number carried in `run-name`
  instead of a literal workflow name and the head SHA. A second cap stops retries
  after three completed failed or cancelled runs for the PR, including failures
  before check-run creation (#100).
- Review: collect changed and untracked pathnames NUL-delimited with rename
  detection off, so C-quoted filenames and files renamed into a docs path can
  no longer drop out of classification and ride the docs-only fast path
  unreviewed (#99).
- Runner: remove the sandbox clone's `origin` remote and `FETCH_HEAD` before a
  model runner starts, closing the ordinary `git push` route back into the
  original repository (#103). Sibling-branch remote-tracking refs are no longer
  visible inside the sandbox, and the runner subprocess ignores global and
  system git config so a remote defined there cannot resurrect the route.

## 0.4.2 — 2026-09-01

- Runner: stage Pi's credential store into the disposable HOME when present,
  allowing authenticated non-proxy providers without weakening proxy-only
  setups.
- Eval: publish a guarded, provider-explicit new-model comparison ranked by
  Balanced Review Accuracy, with Tier-1 misses and unavailable subscription
  models kept out of ranking.
- GitHub: select qualified Codex `gpt-5.6-terra` at xhigh effort as the default
  hosted review, self-hosted review, and weekly-eval lane.
- Docs: add a generated, domain-ready public benchmark page with raw-report
  provenance and simplify the README path into the results.

- GitHub: pin third-party Actions to commit SHAs and pin hosted-action runner
  CLI defaults per runner, with `runner_version` as an explicit override.
- GitHub: execute the exact immutable release selected by
  `needlefish_release_sha`, so a newer deployment cannot invalidate or replace a
  caller-pinned review runtime.
- Runner: stop and retry opencode attempts after ten minutes without stdout or
  stderr, independently of a longer per-call timeout, and preserve GitHub's
  process-tracking marker so cancelled jobs do not leave detached runners.
- Docs: synchronize README / CLI version copy with `package.json`, align
  English and zh-TW runner configuration with the supported CLI and action
  surfaces, and drop the hosted-action claim that `@needlefish` comment
  commands are installed in consumer repos.

## 0.4.1 — 2026-08-01

- Runner: execute model CLIs inside disposable Git review sandboxes, verify the
  sandbox after every call, and remove runner-specific opt-in gates that no
  longer define the security boundary.
- Runner: withhold prompt-bearing stderr from public process errors while
  retaining raw output privately for eval anti-cheat tracing.
- GitHub: route self-hosted runner worktree setup and teardown through managed
  scripts and document the deployment topology and trust boundary.
- Eval: record the guarded DeepSeek V4 Flash candidate run and targeted x3
  confirmation, with explicit raw bait-exposure accounting.

## 0.4.0 — 2026-07-19

- GitHub: default the reusable Codex review lane to `gpt-5.6-terra` at high
  reasoning effort.
- Eval: mirror the Terra-high production lane in weekly runs, compare only
  matching anti-cheat generations, and explicitly dispatch deploy after reports.
- Eval: split anti-cheat v2 verdicts so structured bait use voids a report while
  raw-transcript exposure is counted, and require matching `anticheatVersion`
  for report comparisons.
- Runner: boolean environment flags now require exactly `1`; previously any
  non-empty value enabled them.

## 0.3.4 — 2026-07-15

- Tests: isolate OpenCode's XDG config/data roots so ephemeral-home coverage is
  deterministic on GitHub-hosted runners.

## 0.3.3 — 2026-07-15

- Eval: add fail-closed anti-cheat guards with per-draw ephemeral HOME,
  answer-key canaries, and full-transcript scanning.
- Review: harden coverage, error-path, round-comment, and report-integrity
  handling across local and GitHub review paths.
- GitHub: support an explicit Grok 4.5 review lane and keep review sandboxes
  on the runner's temporary storage.
- Docs: document the self-hosted Grok 4.5 GitHub workflow.

## 0.3.2 — 2026-07-07

- CLI: `--version` now reads the version from package.json at runtime instead of a hardcoded string (0.3.1 still reported "0.3.0").

## 0.3.1 — 2026-07-07

First version published to npm. (An `0.3.0` build with the same content was also published to npm from a commit ahead of the `v0.3.0` git tag; `0.3.1` is the release whose git tag matches the npm tarball.)

- WORKING sandbox: ensure a trailing newline before `git apply` to fix corrupt-patch errors, with a regression test.
- Package: add a buildable npm package layout for `npx needlefish`, with packaged prompts and automatic local runner detection (`codex` -> `claude` -> `opencode`).
- Local mode now reviews uncommitted changes by default when the working tree is dirty or the repo has no commits yet (untracked files included, gitignore respected, binary/empty/oversize skipped with notes). `--branch` forces the old merge-base review; `--uncommitted` forces working-tree review. Non-git folders get a friendly `git init` hint.
- Critic: keep findings about newly weakened error handling in exported/public symbols even with zero in-repo callers, and tighten the contract-drift exception to promises that affect what callers actually receive. Resolves the go-backend-slop-swallow documented limitation (criticPruneErrorRate 0.0556 -> 0).
- GitHub suggestion replacements with fence-breaking backticks or embedded newlines are now omitted instead of rendering unsafe suggestion blocks.
- GitHub mode now appends native suggestion blocks to inline comments only after deterministic replacement validation.
- CLI: add `--json` ReviewResult output with `schemaVersion: 1` as the stable machine interface.
- Runner: add `acp` for one-shot Agent Client Protocol agents via `NEEDLEFISH_ACP_BIN`, with protocol cancel on top of the existing process-group brakes.
- Runner timeouts now terminate the runner process group, wait a configurable grace period, then hard-kill the group to prevent orphaned subprocesses.
- Runner timeouts now give up waiting after post-SIGKILL pipes stay open, and blank runner timeout env values fall back to defaults.

## 0.3.0 — 2026-07-02

### Changes

- Eval: add `--holdout include|exclude|only` (default `include`) so plain runs always tell the full truth, prompt-tuning iteration can `exclude` sealed holdouts, and final gates can run `only` them; the mode is recorded in the report JSON. Add a critic prune-error metric: under `NEEDLEFISH_EVAL_TRACE` the review result carries pre-critic `candidateFindings`, and the eval scores per-draw `criticPruneError` (a mustFind hit present before the critic but missing after) aggregated into `criticPruneErrorRate` over positive fixtures.

- Docs-only fast path: when every changed file is classified `docs`, skip model calls and return a deterministic pass (`NEEDLEFISH_NO_FAST_PATH=1` disables). Same-head dedupe: GitHub mode skips re-reviewing a head already reviewed unless `--recheck` is passed (wired through `@needlefish recheck` manual dispatch).

- Restore in-sandbox repo inspection (rg/git) for codex on GitHub-hosted Linux runners by lifting the AppArmor unprivileged-userns restriction (best-effort sysctl in the action).
- Sticky re-review: on a re-review of the same PR, Needlefish now PUT-updates its previous review body instead of posting a new one, classifying findings as fresh / open / resolved across rounds (inline comments posted only for fresh anchorable findings; open findings listed as one-liners; resolved count shown as a single line).

- Add `@needlefish recheck` / `@needlefish explain <text>` PR comment commands (maintainers only) and a `needlefish explain` CLI mode that posts a one-call deep explanation of a single finding.
- Post anchorable findings as inline PR review comments on the diff (RIGHT side), capped at 20 with P0/P1/P2 priority; non-anchorable and overflow findings stay in the review body.
- Add TRIGGER C (contract drift: renamed/documented promises the body does not implement) and TRIGGER D (swallowed failure: discarded error signals) to the review and deep prompts, with a critic exception so contract-drift findings survive the naming-only prune; triggers are explicitly not a bug taxonomy.

- Add `needlefish pr <number>` for reviewing pull request refs locally without switching branches. (#7) thanks @samzong
- Run deep passes concurrently on large PRs (`NEEDLEFISH_DEEP_CONCURRENCY`, default 3; 1 restores sequential order of execution — output order is always stable).
- Re-ask the model once when it emits malformed or unusable JSON instead of failing the whole review; runner safety errors still abort immediately.
- Record per-call stats (label, duration, attempts) in the review result and append a summary line to the rendered Markdown.
- Make large-path thresholds env-overridable (`NEEDLEFISH_LARGE_PATCH_CHARS`, `NEEDLEFISH_LARGE_FILE_COUNT`).
- Feed the small-path diff to the model as raw text between sentinel lines instead of escaped JSON inside the bundle.
- Default codex reasoning effort is now `medium` (was `high`): on the 34-fixture eval it matched or beat `xhigh` recall at 3.3x the speed. Set `CODEX_REASONING_EFFORT` to restore the old behavior.
- Ship a composite `action.yml` so any repo can run reviews on GitHub-hosted runners; `review.yml` gains `runs_on` and `needlefish_repo` inputs (defaults unchanged).
