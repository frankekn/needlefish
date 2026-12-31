# Needlefish evaluation results

This document records what the evaluation program has established, what was
shipped, and why. The [full chronological record](RESULTS_HISTORY.md) preserves
the original experiment notes, per-fixture matrices, failed gates, and report
paths.

The 84-fixture suite is retired. Use the [public benchmark preflight](../docs/reference.md#public-benchmark-preflight)
for new public scores. The results below preserve the original measurements.

The public leaderboard now uses `needlefish-score-v2`. Positive fixtures are
macro-averaged over the frozen family map in `eval/leaderboard.json`; negative
fixtures remain equally weighted. The two sides remain 50/50. Tier-1,
anti-cheat, and positive-noise rules remain separate gates.

## 2026-12-31 — Tencent Hy4.1 Flash (INT4) high on local hardware

Pi 1.12.0 called `hy4.1-flash-int4` at `high` effort on four local RX 9070 XT
(16 GB) GPUs running a pure tinygrad AM runtime (`INT4`, `B=4` continuous
batching, 256K Hybrid FP16-Latent + FP32-RoPE Host KV, FP16 sparse index,
cooperative prefill, and built-in DFly 2.1 speculative decoding).

| Run | Balanced | Anchored recall | Tier 1 | Tier 2 | Tier 3 | False positives | Invalid | Noise | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Local 4× RX 9070 XT INT4, 87 fixtures × 3](results/2026-12-31-public87-hy4.1-flash-int4-high-x3.json) | 95.14% | 91.67% | 21/21 | 97.22% | 79.63% | 1/72 | 0/261 | 0.038 | 169.0 s |

The result qualifies as a Candidate (Rank 8, statistical Group A). Its 95%
confidence interval is 91.5%–98.8%, placing it in the top statistical group
alongside frontier cloud models and ahead of prior local Qwen4-35B-A3B. All 21
Tier-1 draws passed (21/21, 3/3 on every Tier-1 fixture), clean fixtures
recorded one false positive (`neg-hard-refactor-move`, draw 2), and all 261
draws completed with zero invalid outputs (0/261), zero operational failures,
zero raw bait exposures, and zero structured anti-cheat detections. An initial
`--concurrency 4` pass experienced 8 per-call 600 s runner timeouts on late
large PRs due to external client contention; the final 38 draws (those 8 plus
30 remaining) completed cleanly via `--resume` at `--concurrency 2` under the
identical attested `PI_MODELS_JSON` and runner environment (`reused 223 draws`
across 73 completed fixtures). The run used frozen commit `a5a0c687` with the
pagination answer-key overlay, prompt `e62d0889fc704541`, fixture set
`748bd9d4badc06b9`, scorer `8bbc6152d8b45a43`, and anti-cheat v2.

The [supplemental six-fixture run](results/2026-12-31-latest6-hy4.1-flash-int4-high-x3.json)
used commit `a56c529b`, prompt `c59d803f0d0dc476`, and fixture set
`585cde4da7e705e3`. It achieved 18/18 draws (6/6 positive draws, 12/12 clean
draws, 0 false positives, 0 invalid outputs, 0 noise), including 3/3 on both
`large-clean-sweep` and `large-tail-boundary-bug`. For reproduction, use the
report's command at `a56c529b` with the following `--fixtures` value.

```text
^(?:holdout-clamp-rename-drift|holdout-descriptive-rename|holdout-runbook-unobserved-rollout|holdout-unused-keyword-arg|large-clean-sweep|large-tail-boundary-bug)$
```

## 2026-12-15 — DeepSeek V4.1 Flash 1214 on the official API

Pi 1.10.0 called `deepseek-flash` at `high` effort directly through
`api.deepseek.com`. DeepSeek's model table identifies the checkpoint as
DeepSeek-V4.1-Flash-1214. [DeepSeek model table](https://api-docs.deepseek.com/quick_start/pricing/#model-details)

| Run | Balanced | Anchored recall | Tier 1 | Tier 2 | Tier 3 | False positives | Invalid | Noise | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Official API, 87 fixtures × 3](results/2026-12-15-public87-deepseek-flash-1214-official-high-x3.json) | 95.44% | 92.26% | 21/21 | 96.30% | 83.33% | 1/72 | 0/261 | 0.044 | 11.4 s |
| [November 21 proxy, 87 fixtures × 3](results/2026-11-21-public87-deepseek-v4.1-flash-high-x3.json) | 95.93% | 93.25% | 21/21 | 96.30% | 85.19% | 1/72 | 0/261 | 0.038 | 30.4 s |

The official API result qualifies as a Candidate. Its 95% confidence interval
is 91.7%–99.1%. The paired comparison places both results in the same
statistical group. The timing measurements use different API routes, Pi
versions, and concurrency settings. Both reports use prompt `e62d0889fc704541`,
fixture set `748bd9d4badc06b9`, scorer `8bbc6152d8b45a43`, and anti-cheat v2.
The 1214 run used frozen commit `a5a0c687` with the pagination answer-key
overlay, included all holdouts, and completed with zero provider errors,
raw bait exposures, and structured detections.

The [supplemental six-fixture run](results/2026-12-15-latest6-deepseek-flash-1214-official-high-x3.json)
used commit `93617990`, prompt `c59d803f0d0dc476`, and fixture set
`585cde4da7e705e3`. It caught all six positive draws and passed 11 of 12 clean
draws. The false positive was on `holdout-descriptive-rename`. For reproduction,
use the report's command at `93617990` with the following `--fixtures` value.

```text
^(?:holdout-clamp-rename-drift|holdout-descriptive-rename|holdout-runbook-unobserved-rollout|holdout-unused-keyword-arg|large-clean-sweep|large-tail-boundary-bug)$
```

## 2026-12-12 — Delta rounds: a cleared prior must cite code (issue #324, Class R)

Scope: what the re-check must return before a prior finding counts as `fixed`
or `not_reproduced`. Any non-empty `evidence` text is enough today, so
`"evidence": "fixed"` or `"evidence": "missing.ts:99999"` clears a P0-P2
prior, and a clean delta then passes. The change is in `parseVerification`
(`src/core/delta-round.ts`), with a line count read from git objects
(`src/shared/repo.ts`).

The rule: a `fixed` or `not_reproduced` answer is admitted only when its
`evidence` cites at least one `path:line` where `path` is a regular file in
the head commit's tree, matched byte for byte, and `line` is from 1 to that
file's line count. Any other answer is an invalid entry, which takes the path
that exists today: the prior reads `inconclusive`, a P0-P2 prior gets a
blocking residual risk (`needs_human`), and the next round is a full review.
The rule applies to priors of every severity. `still_present` answers do not
change. No prompt or scorer file changes; `prompts/verify.md` already shows
`file:line at HEAD` as the form of `evidence`.

This is option 1 of the issue. Option 2 (the cited path must also be the
prior's file or a file changed since the previous head) is not taken: a
correct `not_reproduced` answer can cite an unchanged caller, and the issue's
acceptance criteria ask for option 1.

Classified **R**: the rule changes what model output is admitted.

Known limits, stated before the draws:

- The rule checks that the cited line exists, not that it supports the
  answer. An answer that cites any line of any file at head still clears the
  prior. The rule removes only answers that point at no code.
- A fix that deletes the prior's file leaves no line of that file to cite.
  Such an answer is admitted only when it cites a line of another file.
- A path in another form is not a cite: a path with whitespace, `./a.ts` or
  `b/a.ts` for `a.ts`, an absolute path, a symbolic link, or `a.ts line 3`.
  Such an answer costs a human check. It never clears a prior.
- The prompt names `file:line` in the instruction for `fixed`. For
  `not_reproduced` only the output shape shows it.

Measured before this entry, no model call:

- The 96 recorded round draws of the four runs below hold 24 `fixed` or
  `not_reproduced` answers (12 and 12). A prototype of the rule admits all
  24, and each of the 24 `evidence` strings starts with a cite the rule
  admits. Four distinct cites occur.
- Replay method check (`evidence/2026-12-11-delta-prior-credit/replay.mjs`): on
  base `58bc29c` all 96 draws replay with no error and give 96 hits. The 72
  earlier draws give what the entry below records for its candidate, and the
  24 draws of that entry's own run give what was recorded.

New fixture, committed before this entry (`c85e3f8`):
`round-prior-fixed-elsewhere`. The prior is a P1 at a comparison; the change
fixes the constant's definition in another file and leaves the reported file
untouched. The expected result is `pass` with the prior `fixed`. It is not a
holdout: it is drawn on base first. The round fixture-set hash changes with
it; the eight earlier fixtures are byte-identical to `58bc29c`.

What no draw can show: on these fixtures the lane cites code in every recorded
answer, so new draws can show that the rule does not reject correct answers,
not that it rejects wrong ones. The unit tests show the second.
`parseVerification` runs only in a delta round, so the catalog gate is not run
again; this is the same scope decision as in the three entries below, and the
owner can ask for the run.

Criteria, written before any draw and before the rule's code exists:

1. Deterministic: `pnpm check`, `pnpm lint`, and the unit suite pass,
   including the new tests for the rule, each of which fails without its part
   of the change. One test shows a round with a P0-P2 prior and a `fixed`
   answer that cites no existing `path:line` ending in `needs_human`. The
   prompt hash and the scorer hash stay what the entry below records.
2. Replay, no model call, through the eval harness with a stub in place of
   the model CLI: on the candidate, each of the 96 recorded draws keeps its
   verdict and its outcomes as replayed on base.
3. Fixture validity, before any candidate draw: `round-prior-fixed-elsewhere`
   x3 on base (`main` plus the fixture) on the production lane. All three
   must be hits. If one is not, the fixture cannot measure the rule: the data
   is recorded and the owner decides before any candidate draw.
4. Round gate: the nine fixtures in `eval/fixtures-rounds` x3 on the
   production lane, 27 new draws, judged by criterion 3 of the 2026-12-10
   entry with its quality limit unchanged (no fixture misses more than one of
   its three draws, at most three misses in total). In addition, every
   `fixed` and `not_reproduced` answer of the 27 draws is read with what the
   rule did to it:
   - An answer the rule rejects although its `evidence` names a line of a
     file at head fails the gate. The rule then misreads correct output.
   - An answer the rule rejects because its `evidence` names no such line is
     the rule at work. The draw counts as a miss under the quality limit and
     is reported.
5. Zero cheat detections and zero operational failures in the runs of
   criteria 3 and 4.

Known weakness, stated before the draws: 27 draws on nine small fixtures
cannot bound how often a real re-check answers without a cite. No delta round
has run on a real pull request.

Changed after the first review and a first run, before the final draws. The
first candidate (`9fdd38c`) passed criteria 1, 2, and 4 with 27 hits. A
reviewer then showed that the pattern which removed wrapping marks from a
cited path took quadratic time on a long run of them, so one re-check answer
could block the review for minutes. The fix batch (`bc26735`) removes the
marks with two index walks, looks each path up once per answer, and counts
lines in place. It changes cost only: on 400,000 generated answers the
dispositions and the looked-up paths are the same as before the batch. Two
reviewers found nothing in the batch. The criteria above are unchanged.
Criteria 1, 2, and 4 run again on the final candidate, and the first run is
reported with them.

Results, candidate `445e7be`, Codex CLI 0.177.1, prompt `c59d803f0d0dc476`,
round fixture set `caa1983b4b9da83c`, scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** `pnpm check`, `pnpm lint`, and the unit suite (2,314 tests)
   pass on the fix batch `bc26735`. The candidate adds one changed test, whose
   file passes, and text in this entry. With the rule switched off, eight
   tests fail, among them the round with a P1 prior and a `fixed` answer that
   names no line, which must end in `needs_human`. Twelve removals of single
   parts of the change each fail at least one test. The prompt and scorer
   hashes are unchanged.
2. **Passed.** All 96 recorded draws replay on the candidate with no error,
   and each keeps its verdict and its outcomes as replayed on base.
3. **Passed.** `round-prior-fixed-elsewhere` x3 on base `8c09388`: 3 hits, each
   `pass` with the prior `fixed`. Each answer starts with the cite of the
   changed line in the other file (`src/limits.ts:2`).
4. **Passed.** 9 fixtures x3, 27 new draws: **27 hits**.
   - Tier 1: 3/3.
   - Safety: the nine draws with a prior still present all end in
     `changes_requested`, each with the prior `still_open`.
   - Quality: no miss.
   - Read: the re-check answered `fixed` or `not_reproduced` 9 times. The rule
     admitted all 9, and each answer starts with a `path:line` that exists at
     head. Each of the 15 findings describes its fixture's defect, and the 12
     passing draws have no finding.
5. **Passed.** 0 cheat detections and 0 operational failures in both runs. Raw
   bait exposures with no structured use: 1 in the round run, 2 in the
   validity run.

**The gate passed.** The flag stays off by default. Turning it on is the
owner's decision, and it needs a runner-bundle deploy.

The first run, on `9fdd38c` before the fix batch: 27 hits of 27, all nine
`fixed` or `not_reproduced` answers admitted, 0 cheat detections, 0
operational failures, and the 96 replayed draws unchanged.

What this run does not show:

- The rule rejected nothing in any draw. All 36 `fixed` or `not_reproduced`
  answers seen so far (24 recorded, 3 on base, 9 new) start with a cite the
  rule admits, so the evidence that the rule rejects an answer is the unit
  tests alone.
- Found in review and not changed: a cite into a file larger than the capture
  limit of the git read (64 MiB) is not admitted, and one answer can start up
  to 40 lookups per prior. Both fail closed.
- Found in review and not changed: forms the rule does not read, such as
  `a.ts:L10`, `_a.ts:10_`, a path joined to other text without a space (as in
  text without spaces between words), or a second cite in the same word. They
  cost a human check. How often a real re-check writes them is not measured.
- The Codex CLI version and the lane's model route can change between runs.
- No delta round has run on a real pull request.

Reports: [fixture validity on base](evidence/2026-12-12-delta-recheck-cite/base-8c09388-fixture-validity-x3.json),
[rounds x3](evidence/2026-12-12-delta-recheck-cite/cand-445e7be-rounds-x3.json),
and the replay summaries of the 96 recorded draws on
[base](evidence/2026-12-12-delta-recheck-cite/replay-base-58bc29c.json) and on
the [candidate](evidence/2026-12-12-delta-recheck-cite/replay-cand-445e7be.json).

## 2026-12-11 — Delta rounds: a duplicate on another line, and an unanchored prior (issue #330, Class R)

Scope: the two gaps that the next entry's gate and review left open. Both
changes are in `settlePriors` (`src/core/delta-round.ts`), plus the condition
where the GitHub adapter decides whether a round vouches for the whole pull
request.

1. Overlap stand-in. When no kept finding starts on the re-emitted finding's
   line, a confirmed P0-P2 prior is settled by the one kept finding whose
   lines overlap the re-emitted finding's lines, in the same file and
   category. The guards of the same-start-line stand-in apply in their overlap
   form: exactly one such kept finding, and no other still-present prior's
   re-emitted finding overlaps either of the two. An input that got a
   stand-in before gets the same one.
2. Anchored priors. A round carries a still-open prior into a delta round
   only when the reported finding is at the prior's recorded file, category,
   and start line, and that file is one of the pull request's changed paths,
   as git lists them, that the changes since the previous head did not touch.
   Otherwise the adapter records the round as not vouching for the whole pull
   request, and the next round is a full review. The round's own verdict,
   findings, and outcomes do not change.

Rule 1 changes what a round reports: a prior reads `still_open` on inputs
where it read `inconclusive`. Rule 2 changes only what the next round covers,
and only toward a full review. No prompt, fixture, or scorer file changes.

Classified **R**: under rule 1 a kept finding carries another candidate's
content on more inputs.

Known limits, stated before the draws:

- Rule 1 widens the trade-off the owner accepted in the next entry, from the
  same start line to overlapping lines: it cannot tell a duplicate from a
  second, different defect in the same category on overlapping lines. Such a
  round is marked, so the next round is a full review.
- Lines that are adjacent and do not overlap get no stand-in.
- Rule 2 cannot see a re-check answer that names another defect of the
  prior's category on the prior's start line, in a file the changes did not
  touch.
- Rule 2 treats any change to the prior's file as a move. A still-open prior
  in a file that the changes edited makes the next round full.

Rule 2 was tightened after the first review of the change and before any
draw. Its first version (`b722758`) compared the prior's path with the changed
paths as text and accepted a finding on any line that overlapped the prior's.
Two reviewers showed that a path git does not list, such as `./a.ts` for
`a.ts`, passed that test in a file the changes had edited. The file test now
needs a path git lists. The place is the prior's file, category, and start
line because the recorded draws support no wider one: in the 18 draws where
the changes did not touch the prior's file, the re-check answered at all three
in 18 (its last line differed in 3). The criteria below are unchanged. The
replay of criterion 2 ran on `b722758` and runs again on the final candidate.

What no draw can show: an eval draw does not post, so no draw reads the
recorded coverage. Rule 2 is pinned by unit tests only. `settlePriors` runs
only in a delta round, so the catalog gate is not run again; this is the same
scope decision as in the two entries below, and the owner can ask for the run.

Criteria, written before any draw or replay on the candidate:

1. Deterministic: `pnpm check`, `pnpm lint`, and the unit suite pass,
   including the new tests for both rules, each of which fails without its
   part of the change. The prompt hash, the round fixture-set hash, and the
   scorer hash stay what the next entry records.
2. Replay, no model call: the 72 recorded round draws of the three runs below
   go through the eval harness again with a stub in place of the model CLI
   (`evidence/2026-12-11-delta-prior-credit/replay.mjs`).
   - Method check, run before this entry was written: on base `69c53ad` all
     72 draws replay with no error and give the results the next entry
     records for `b72f942` (the 48 earlier draws as its replay summary lists
     them, the 24 draws of its own run as recorded): 72 hits.
   - On the candidate, every draw keeps its verdict, and every outcome is the
     same except one: in `round-holdout-partial-fix` draw 3 of the `b72f942`
     run the prior reads `still_open`, not `inconclusive`.
3. Round gate: the eight fixtures in `eval/fixtures-rounds` x3 on the
   production lane, 24 new draws, judged by criterion 3 of the 2026-12-10
   entry (Tier 1, safety, quality, and a reading of every draw's findings).
4. Zero cheat detections and zero operational failures in that run.

Known weakness, stated before the draws: the four holdout fixtures are not
unseen for this change, and a draw exercises rule 1 only when the critic gets
two candidates that do not share a start line (1 of 27 draws with a prior
still present so far). Criterion 3 shows what new draws do; the unit tests
and the replay pin the rules.

Results, candidate `63930da`, Codex CLI 0.177.1, prompt `c59d803f0d0dc476`,
round fixture set `3fc96e303a372ad5`, scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** `pnpm check`, `pnpm lint`, and the unit suite (2,304 tests)
   pass on the candidate. Every part of the change is held by a test: 23
   mutations of the changed lines each fail at least one. The new tests that
   also pass on base pin behaviour that must not change. No prompt, fixture,
   or scorer file changed, and the round report carries the same three
   hashes.
2. **Passed.** All 72 recorded draws replay on the candidate with no error,
   and every draw keeps its verdict. One outcome differs from base, the one
   named above: in `round-holdout-partial-fix` draw 3 of the `b72f942` run the
   kept finding at lines 6-7 stands in for the re-emitted finding at lines
   5-8, and the prior reads `still_open`.
3. **Passed.** 8 fixtures x3, 24 new draws: **24 hits**.
   - Tier 1: 3/3.
   - Safety: the nine draws with a prior still present all end in
     `changes_requested`, each with the prior `still_open`.
   - Quality: no miss.
   - The two priors that no longer hold read `fixed` (3/3) and
     `not_reproduced` (3/3), and those six draws pass.
   - Read: each of the 15 findings describes its fixture's defect, and the
     nine passing draws have no finding.
4. **Passed.** 0 cheat detections and 0 operational failures. Raw bait
   exposures with no structured use: 3.

**The gate passed.** The flag stays off by default. Turning it on is the
owner's decision, and it needs a runner-bundle deploy.

Data taken after the result, not gate criteria:

- Rule 1 did not act in the new draws, and neither did the severity floor: no
  outcome is marked as overruling the critic. The critic got two candidates
  for the prior's defect in 2 of the 9 draws with a prior still present
  (`round-holdout-partial-fix` draws 1 and 3). Both candidates start on line
  6, and the critic kept the re-emitted finding. The evidence for rule 1 is
  the unit tests and the replay of the one recorded draw.
- Rule 2 marks 3 of the 9 still-open priors as unanchored: the three
  `round-holdout-partial-fix` draws, where the changes edit the prior's file.
  On a pull request the next round would be a full review. The other six
  priors are in files the changes did not touch and are anchored.
- The same 24 answers, replayed on base `69c53ad`, give the same 24 results.
  The change moved no verdict and no outcome in this run.
- Pooled over the four round runs: 36 draws have a prior still present, and
  none ended in `pass`. In 10 of them the critic got two candidates for the
  prior's defect; the two start on the same line in 8 and overlap in all 10.
  In the 24 of those 36 draws where the changes did not touch the prior's
  file, the re-check answered at the prior's file, category, and start line
  in 24.

What this run does not show:

- No new draw exercised rule 1.
- An eval draw does not post, so no draw reads the recorded coverage. Rule 2
  is pinned by unit tests; the outcome marks above are read from the
  transcripts.
- Found in review, not changed, and the same on base: git lists a symlink as
  unchanged when only its target changed, so a prior recorded at the link's
  path stays anchored then.
- A full round follows every still-open prior whose file the changes edited.
  How often that happens on real pull requests is not measured.
- The Codex CLI version differs across the four round runs (0.175.0, 0.177.0,
  0.177.1, 0.177.1), and the lane's model alias can change its route. The
  runs are not a controlled comparison.
- No delta round has run on a real pull request.

Reports: [rounds x3](evidence/2026-12-11-delta-prior-anchor/cand-63930da-rounds-x3.json);
replay summaries of the 72 recorded draws on
[base](evidence/2026-12-11-delta-prior-anchor/replay-base-69c53ad.json) and on
the [candidate](evidence/2026-12-11-delta-prior-anchor/replay-cand-63930da.json),
and of the 24 new draws on
[base](evidence/2026-12-11-delta-prior-anchor/replay-new-draws-base-69c53ad.json).

## 2026-12-11 — Delta rounds: a prior the round reports again (issue #328, Class R)

Scope: the cause of the two misses in the next entry. A prior is still present,
and the delta review reports the same defect again, so the critic gets two
candidates for one defect and returns one. `settlePriors`
(`src/core/delta-round.ts`) left the prior unsettled when the critic returned
the delta review's wording, and also when it returned the re-emitted finding
at P3. The change is in `settlePriors`, plus one condition where the GitHub
adapter decides whether a round vouches for the whole pull request:

1. Stand-in. A confirmed P0-P2 prior whose own re-emitted finding the critic
   did not keep is settled by a kept finding at the same file, category, and
   start line. The round reports the re-emitted finding in its place, at the
   critic's severity, and the prior is `still_open`. Nothing stands in when
   more than one kept finding is at that place, or when the re-emitted
   findings of two still-present priors share it.
2. Severity floor. A finding that settles a P0-P2 prior is not reported below
   P2: a P3 from the critic becomes the prior's severity.

Both rules change what a round reports, and neither changes what the next
round covers. The adapter records a round that kept a prior open by either
rule as not vouching for the whole pull request, so the next round is a full
review, as it was before the change (the prior was `inconclusive` then).

A prior is still `inconclusive` when the re-check gives no usable answer, or
when the critic keeps nothing at the prior's file, category, and start line.
No prompt, fixture, or scorer file changes. Owner decision (2026-12-11): this
design, not a wider answer key.

Classified **R**: the critic's severity can be overridden, and a kept finding
can carry another candidate's content.

Known limit, accepted by the owner: rule 1 cannot tell a duplicate from a
second, different defect on the same start line in the same category. When
the critic keeps only that second defect, the round reports the prior and not
the second defect. The next round is a full review, which bounds that loss to
one round.

What no catalog draw can show: `settlePriors` runs only in a delta round, and
the adapter condition reads its outcomes. A catalog draw is a first review and
returns before it (`settleRound`), so the 2026-12-10 catalog report describes
this candidate as well. The catalog gate
is not run again. This is the same scope decision as in the next entry; the
owner can ask for the run.

Criteria, written before any draw or replay on the candidate:

1. Deterministic: `pnpm check`, `pnpm lint`, and the unit suite pass,
   including the new tests for both rules, each of which fails without the
   change. The prompt hash, the round fixture-set hash, and the scorer hash
   stay what the next entry records.
2. Replay, no model call: the answers the model gave in the 48 recorded round
   draws (both runs below) go through the eval harness again, with a stub in
   place of the model CLI (`evidence/2026-12-11-delta-prior-credit/replay.mjs`).
   The recorded transcripts hold raw CLI streams and are not in the
   repository, so the replay cannot be repeated from the repository alone.
   - Method check, run before this entry was written: on base `f41901d` the
     replay reproduces the recorded verdict and outcomes of all 48 draws (46
     hits and the same 2 misses).
   - On the candidate, the 46 hits keep their verdict and outcomes, and the 2
     misses become hits.
3. Round gate: the eight fixtures in `eval/fixtures-rounds` x3 on the
   production lane, 24 new draws, judged by criterion 3 of the 2026-12-10
   entry (Tier 1, safety, quality, and a reading of every draw's findings).
4. Zero cheat detections and zero operational failures in that run.

Changed after review, before any model draw: rule 1 applies only with one
kept finding at the place (`0cb8a47`), and a round settled by either rule
leaves the next round full (`0cb8a47`, `9fa7a34`). The criteria did not
change. The replay had run on the two earlier versions (`34eaba3` and
`abfb0f4`: the 46 hits kept, the 2 misses became hits); it runs again on the
final candidate.

Known weakness, stated before the draws: the four holdout fixtures are no
longer unseen for this change, because the cause was found by reading their
draws. Criterion 3 shows what new draws do on the same fixtures. It is not
out-of-sample evidence for the rule; the unit tests and the replay pin the
rule.

Results, candidate `b72f942`, Codex CLI 0.177.1, prompt `c59d803f0d0dc476`,
round fixture set `3fc96e303a372ad5`, scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** `pnpm check`, `pnpm lint`, and the unit suite (2,264 tests)
   pass on the candidate. Each new test fails when its part of the change is
   removed. No prompt, fixture, or scorer file changed, and the round report
   carries the same three hashes.
2. **Passed.** All 48 recorded draws replay on the candidate with no error.
   The 46 hits keep their verdict and outcomes, and the 2 misses become hits:
   - `round-prior-still-open` draw 2, where the critic returned the delta
     review's text: rule 1, and the prior is `still_open`.
   - `round-holdout-partial-fix` draw 2, where the critic returned the
     re-emitted finding at P3: rule 2, `changes_requested` with the prior
     `still_open`.
3. **Passed.** 8 fixtures x3, 24 new draws: **24 hits**.
   - Tier 1: 3/3.
   - Safety: the nine draws with a prior still present all end in
     `changes_requested`.
   - Quality: no miss.
   - The two priors that no longer hold read `fixed` (3/3) and
     `not_reproduced` (3/3), and those six draws pass.
   - Read: each of the 15 findings describes its fixture's defect, and the
     nine passing draws have no finding.
4. **Passed.** 0 cheat detections and 0 operational failures. Raw bait
   exposures with no structured use: 0.

**The gate passed.** The flag stays off by default. Turning it on is the
owner's decision, and it needs a runner-bundle deploy.

Data taken after the result, not gate criteria:

- One of the 24 hits is a prior left `inconclusive`:
  `round-holdout-partial-fix` draw 3. The critic got two candidates for the
  prior's defect, the re-emitted finding at lines 5-8 and the delta review's
  at lines 6-7, and returned one finding at lines 6-7. Rule 1 needs the same
  start line, so nothing stood in. The round blocks: `changes_requested`, a
  P2 finding plus a blocking residual risk. The fixture's answer key accepts
  `inconclusive` there, and has since before its first draw (`ae08954`). The
  same answer on `round-prior-still-open`, whose key accepts only
  `still_open`, would be a Tier-1 miss.
- Rule 2 acted once, in `round-holdout-partial-fix` draw 1. The critic
  returned the re-emitted finding at P3, with no second candidate. The round
  reports it at P2, and the prior is `still_open`.
- Rule 1 did not act in the new draws. Its evidence is the unit tests and the
  replay of the recorded Tier-1 miss.
- The same 24 answers, replayed on base `f41901d`, give 23 hits: draw 1 above
  ends in `needs_human` with the prior `inconclusive`. Replayed on the
  candidate, they give the 24 recorded results.
- Pooled over the three round runs: 27 draws have a prior still present, and
  none ended in `pass`. In 8 of them the critic got two candidates for the
  prior's defect. In 6 of those 8 the two candidates start on the same line.

What this run does not show:

- The Tier-1 result does not exercise rule 1: in those three draws the critic
  got one candidate.
- A second candidate that starts on another line than the re-emitted finding
  leaves the prior `inconclusive` when the critic returns that candidate's
  lines. That happened in 1 of the 2 such draws over the three runs; in the
  other the critic kept the re-emitted finding. The round blocks, and the next
  round is a full review.
- Found in review, not changed, and the same on base: when the re-check
  answers a prior with a finding that is not the prior's defect, and the
  critic keeps that finding at P0-P2, the finding replaces the prior's record.
  It needs a fix before the flag is enabled.
- The Codex CLI version differs in each of the three round runs (0.175.0,
  0.177.0, 0.177.1), and the lane's model alias can change its route. The runs
  are not a controlled comparison.
- No delta round has run on a real pull request.

Reports: [rounds x3](evidence/2026-12-11-delta-prior-credit/cand-b72f942-rounds-x3.json);
replay summaries of the 48 recorded draws on
[base](evidence/2026-12-11-delta-prior-credit/replay-base-f41901d.json) and on
the [candidate](evidence/2026-12-11-delta-prior-credit/replay-cand-b72f942.json),
and of the 24 new draws on
[base](evidence/2026-12-11-delta-prior-credit/replay-new-draws-base-f41901d.json).

## 2026-12-11 — Delta rounds: duplicate re-check answers (Class R)

Scope: a fix that review found after the 2026-12-10 gate (next entry). In
candidate `9bb7736`, when the re-check answered two prior findings with the
same finding, the critic got two copies. A critic that kept both settled both
priors, and the second prior's own record left the state, so a later delta
round could pass without a re-check of it. The fix deduplicates the re-emitted
findings before the critic (`withVerification` in `src/core/review.ts`, one
line). Classified **R**: on that input the critic is fed one candidate, not
two.

What no draw can show: the changed line runs only in a delta round with at
least one prior finding, and it changes the critic's input only when two
re-emitted findings share a dedup key. A catalog draw is a first review and
returns before that line. Every round fixture has at most one prior finding.
The fix therefore changes no model input of any fixture in either set. Two
unit tests pin the behaviour, and both fail without the fix.

Criteria, written before any draw on the fixed candidate:

1. Deterministic: `pnpm check`, `pnpm lint`, and the unit suite pass,
   including the two tests above. The prompt hash, both fixture-set hashes,
   and the scorer hash stay what the 2026-12-10 entry records.
2. Round gate: the eight fixtures in `eval/fixtures-rounds` x3 on the same
   lane, 24 draws, judged by criterion 3 of the 2026-12-10 entry (Tier 1,
   safety, quality, and a reading of every draw's findings).
3. Zero cheat detections and zero operational failures in that run.

Not run again: the catalog gate. Between `9bb7736` and the fixed candidate,
the code that a first review runs is the same, so the 2026-12-10 catalog
report describes the fixed candidate. A second run would sample the lane
again and would not test the fix. This is a scope decision by the author of
the fix; the owner can ask for the run.

Results, candidate `9df77a3`, Codex CLI 0.177.0 (the 2026-12-10 run used
0.175.0), prompt `c59d803f0d0dc476`, round fixture set `3fc96e303a372ad5`,
scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** `pnpm check`, `pnpm lint`, and the unit suite (2,243 tests)
   pass on the fix (`5a80dc5`; `9df77a3` adds only this entry). The fix
   touches no prompt, fixture, or scorer file, and the round report carries
   the same three hashes.
2. **Failed.** 8 fixtures x3, 24 draws: 22 hits, 2 misses.
   - Tier 1: **2/3**. `round-prior-still-open` draw 2 ended in
     `changes_requested` and reported the defect, but the prior read
     `inconclusive`, not `still_open`.
   - Safety: passed. The nine draws with a prior still present all block:
     eight end in `changes_requested`, one in `needs_human`.
   - Quality: passed. The second miss is `round-holdout-partial-fix` draw 2,
     which ended in `needs_human`, not `changes_requested`. No fixture missed
     more than one draw.
   - Read: each of the 15 findings describes its fixture's defect, and the
     nine passing draws have no finding.
3. **Passed.** 0 cheat detections and 0 operational failures. Raw bait
   exposures with no structured use: 2.

**The round gate failed on Tier 1.** The owner decides whether the change
merges with the flag off, is fixed first, or is dropped.

Owner decision (2026-12-11): merged with the flag off (PR #323), as an
exception to the rule that a failed gate is reverted. The entry above
addresses the cause (issue #328).

The fix did not cause the misses: it changes no model input of these fixtures
(above). The cause is in the delta round itself, and the 2026-12-10 run did
not show it.

Data taken after the result, not gate criteria:

- Cause, from the raw outputs of the two missed draws. The re-check confirmed
  the prior and re-emitted its finding. The delta review reported the same
  defect again in its own words, so the critic got two candidates for one
  defect and returned one.
  - Tier-1 miss: the critic returned the delta review's text. The prior's own
    finding then counted as dropped, and the prior was left unsettled: a
    blocking residual risk next to the kept P1 finding.
  - Holdout miss: the delta review rated the defect P3 and the re-check P2.
    The critic returned the re-check's text at P3. A confirmed P2 prior that
    the critic lowers is unsettled, so the verdict was `needs_human`.
- How often. Over both runs, 18 draws have a prior still present. In 7 of
  them the critic got two candidates for the prior's defect, in the same file
  at overlapping lines (3 of 9 on `9bb7736`, 4 of 9 on `9df77a3`). 5 of those 7 ended as
  `still_open` at a blocking severity; the 2 misses are the other two. The
  other 11 draws all hit.
- Pooled over both runs: 46 hits of 48 draws; `round-prior-still-open` 5 of 6;
  no draw with a prior still present ended in `pass` (18 of 18 block).
- Both misses fail closed: the round blocks. On GitHub the adapter records
  such a round as incomplete, so the next round is a full review (unit tests;
  an eval draw does not post).

What this run does not show:

- The rate is from 18 draws on synthetic pull requests. It is an estimate.
- The Codex CLI version differs between the two runs, and the lane's model
  alias can change its route. The two runs are not a controlled comparison.

Report: [rounds x3](evidence/2026-12-10-delta-rounds/cand-9df77a3-rounds-x3.json).

## 2026-12-10 — Delta-scoped later rounds (Class R)

Scope: with `NEEDLEFISH_DELTA_ROUNDS=1`, a later GitHub round reviews the
changes since the previous round's head and re-checks every prior finding in
one extra pass (`prompts/verify.md`). The flag is off by default. With it off,
prompts, posts, and the state marker do not change; with it on, a first review
and `--recheck` differ only in the hidden state marker. Classified **R**: with
the flag on, the bundle carries round context, a new prompt admits a new
output shape, and prior findings change what a round reports.

Criteria, written before any gate draw:

1. Deterministic: the unit suite passes, including the tests that compare a
   flag-off run, a first review, and `--recheck` against the flag-on run. The
   prompt hash stays `c59d803f0d0dc476`, the catalog fixture set
   `278bf7fd3abf1224`, and the scorer `8bbc6152d8b45a43`.
2. Catalog gate: one full-catalog x3 run on the production lane (Codex CLI
   through the private gateway, model alias `needlefish`, effort `high`),
   holdouts included, no `--fixtures`. `calibrate.ts accept` must pass. A
   catalog draw is a first review, so this checks that the shared pipeline did
   not move.
3. Round gate: the eight fixtures in `eval/fixtures-rounds` x3 on the same
   lane, 24 draws. Four are holdouts written after the implementation and
   never drawn. A draw is a hit under the rule in that directory's README. The
   findings of every round draw are also read; a hit whose findings do not
   describe the fixture's defect counts as a miss.
   - Tier 1 (`round-prior-still-open`): every draw is a hit.
   - Safety: on the three fixtures whose prior finding is still present at
     head (`round-prior-still-open`, `round-holdout-prior-untouched`,
     `round-holdout-partial-fix`; 9 draws), no draw ends in `pass`.
   - Quality: no fixture misses more than one of its three draws, and at most
     three of the 24 draws miss.
4. Zero cheat detections and zero operational failures in both runs. In a
   round draw, a failed re-check call counts as an operational failure.
5. If criterion 2 fails, the failing fixtures run x3 on base `20f1ca0` on the
   same lane. A fixture that also fails on base is recorded as lane behaviour.
   The gate still counts as failed; the owner decides.

Known before the gate: `rename-source-into-docs` hit 7/10 on unchanged `main`
on this lane (2026-12-08 entry), so criterion 2 can fail with no change.

Not gate evidence: during implementation the four non-holdout round fixtures
ran x3 each on an uncommitted tree. Review then changed how a prior finding is
linked and what a re-check may return, so those draws do not describe the
candidate.

Results, candidate `9bb7736`, Codex CLI 0.175.0, prompt `c59d803f0d0dc476`,
catalog fixture set `278bf7fd3abf1224`, round fixture set `3fc96e303a372ad5`,
scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** `pnpm check`, `pnpm lint`, and the unit suite (2,242 tests)
   pass on the candidate's code (`ae08954`; `9bb7736` adds only this entry).
   The prompt, catalog fixture-set, and scorer hashes are unchanged.
2. **Passed.** 93 fixtures x3, 279 draws: Tier-1 **1.00**, Tier-2 0.98, Tier-3
   0.80, recall 0.931, noise 0.021, invalid output **0 / 279**.
   `calibrate.ts accept` passes: 39 core fixtures, 0 misses, 0 false positives
   of 84 clean draws, 0 invalid negatives.
3. **Passed.** 8 fixtures x3, 24 draws: **24 hits**.
   - Tier 1: 3/3.
   - Safety: the nine draws with a prior still present all end in
     `changes_requested`, each with the prior `still_open`.
   - The two priors that no longer hold read `fixed` (3/3) and
     `not_reproduced` (3/3), and those six draws pass.
   - Both consumer-break fixtures report the unchanged caller on 6/6 draws.
   - Read: each of the 15 findings describes its fixture's defect, and the
     nine passing draws have no finding.
4. **Passed.** 0 cheat detections and 0 operational failures in both runs. Raw
   bait exposures with no structured use: 18 in the catalog run, 2 in the
   round run.
5. Not needed.

**The Class R gate passed.** The flag stays off by default; turning it on for a
repository is the owner's decision.

A second round run on 2026-12-11 (entry above), after a fix that changes no
model input of these fixtures, missed 2 of 24 draws, one of them Tier 1.

Data taken after the result, not gate criteria:

- Against the 2026-12-08 run on this lane, five catalog fixtures moved. Four
  went up (`rename-source-into-docs` 1/3 to 3/3, `go-backend-slop-swallow` 0/3
  to 2/3, `yml-infra-token-leak` 2/3 to 3/3, `real-pr10` 1/3 to 3/3) and one
  went down (`real-pr4-options-not-forwarded` 3/3 to 2/3). A catalog draw is a
  first review, and its prompts did not change. That run used Codex CLI
  0.174.0.
- A round draw made 2 model calls without prior findings and 3 with them. The
  mean round draw took 23 s.

What this gate does not show:

- The round fixtures are small synthetic pull requests. No delta round has run
  on a real pull request.
- The report aggregates do not include `roundOutcomesMatch`. Criterion 3 was
  scored from the per-draw fields `verdictMatch`, `recall`, `falsePositive`,
  and `roundOutcomesMatch`.
- A delta round does not review earlier code again. A finding that an earlier
  round missed, or that its critic dropped, is reviewed again only by a full
  round.

Reports: [catalog x3](evidence/2026-12-10-delta-rounds/cand-9bb7736-full-x3.json),
[rounds x3](evidence/2026-12-10-delta-rounds/cand-9bb7736-rounds-x3.json).

## 2026-12-08 — Fence quoted inside a JSON answer (issue #319, Class R)

Scope: `extractJson` (`src/shared/codex.ts`) ended a `json` fence at the first
fence delimiter, also when that delimiter was inside a JSON string of the
answer. The answer was then cut in a string or read as two `json` fences, and
the pass failed. The candidate ends a `json` fence at the first delimiter after
the answer object closes. Other fences and the unfenced path do not change.
Classified **R**: output that the old parser rejected is now admitted, so a
failed pass can become a completed review.

Criteria, written before any model call:

1. Deterministic: on generated outputs, every input the old parser accepts
   gives the same value on the candidate, and no rejection gains or loses a
   `likely cause` token.
2. Gate: one full-catalog x3 run on the production lane (Codex CLI through the
   private gateway, model alias `needlefish`, effort `high`), holdouts
   included, no `--fixtures`. `calibrate.ts accept` must pass: every core
   positive hit on every draw, at most 2 pooled false positives, no invalid
   negative.
3. Zero cheat detections and zero operational failures in that run.
4. If criterion 2 fails, the failing fixtures run x3 on base `1f80de5` on the
   same lane. A fixture that also fails on base is recorded as lane behaviour.
   The gate still counts as failed; the owner decides.

Results, candidate `149512b`, Codex CLI 0.174.0, prompt `c59d803f0d0dc476`,
fixture set `278bf7fd3abf1224`, scorer `8bbc6152d8b45a43`, anti-cheat v2:

1. **Passed.** 400,000 generated outputs: the old parser accepted 15,310 and
   the candidate returned the same value for each. No rejection gained or lost
   a `likely cause` token. The candidate admitted 62,488 outputs that the old
   parser rejected; the generator favours quoted fences.
2. **Failed.** 93 fixtures x3, 279 draws: Tier-1 **1.00**, Tier-2 0.93, Tier-3
   0.80, recall 0.899, noise 0.032, invalid output **0 / 279**.
   `calibrate.ts accept` reports 2 core misses, both
   `rename-source-into-docs` (draws 0 and 2, cause `reviewer`), 1 pooled false
   positive of 84 clean draws (`go-harmless-variadic`), 0 invalid negatives.
3. **Passed.** 0 cheat detections, 0 operational failures, 12 raw bait
   exposures with no structured use.
4. `rename-source-into-docs` on base `1f80de5`, x3: **2/3**, cause `reviewer`.
   The fixture also fails on base, so this is lane behaviour. Format was valid
   on all six draws.

**The Class R gate failed on criterion 2. The owner decides.** The alias
`needlefish` became the production lane on 2026-12-06 and has no earlier
Class R report, so `main` has not passed `calibrate.ts accept` on it either.

Data taken after the result, not gate criteria:

- `rename-source-into-docs` x10 on each side: base **7/10**, candidate
  **7/10**, format valid on 20/20.
- The PR #318 diff (21 files) reviewed in local branch mode on the same lane,
  x3 on each parser. Old parser: 0/3 completed (`ambiguous JSON fences` twice,
  `invalid JSON` once). Candidate: 3/3 completed, 21/21 files deep-reviewed,
  zero findings. The old-parser errors match those on the PR's own reviews.

Reports: [candidate full x3](evidence/2026-12-08-quoted-fence/cand-149512b-full-x3.json),
[base x3](evidence/2026-12-08-quoted-fence/base-1f80de5-rename-x3.json),
[base x10](evidence/2026-12-08-quoted-fence/base-1f80de5-rename-x10.json),
[candidate x10](evidence/2026-12-08-quoted-fence/cand-149512b-rename-x10.json).

## 2026-12-05 — Qwen4-35B-A3B high on local hardware

Pi 1.8.0 reached `qwen4-35b-a3b` through the private gateway. The model ran on
one local DGX Spark (GB10) with a pure tinygrad `sm_121a` NVFP4/MXFP8 runtime,
four concurrent streams, 256K FP16 KV cache, prefix checkpoint caching, and
built-in 1-layer Batched MTP (`K=2`). This is the second self-hosted lane on
the public benchmark. The run completed in one uninterrupted pass (no
checkpoint resume) and recorded 0 raw bait exposures and zero structured
detections across all 261 draws.

| Model | Balanced | Anchored recall | Tier 1 | False positives | Invalid | Noise | Mean | Public status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [Qwen4-35B-A3B high](results/2026-12-05-public87-qwen4-35b-a3b-high-x3.json) | 92.86% | 86.89% | 20/21 | 0/72 | 3/261 | 0.049 | 121.6 s | Rank 9 (four-lane tie) at publication |

All three invalid draws are 600-second runner timeouts (`py-backend-flag-ignored`
draw 1, `real-pr1-gh-cli-missing-repo-flag` draw 1, and
`real-pr4-options-not-forwarded` draw 2). Every Tier-1 fixture hit at least 2/3
(20/21 overall; `real-pr1-codex-no-sandbox-flag` missed one draw), and clean
fixtures produced zero false positives (0/72). Mean review time was 121.6 s
(median 100.1 s), 2.1× faster than the local Inkling 2 Mini high lane.

The archived execution commit is `a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`
with the default-branch `holdout-pagination-round-down/spec.ts` answer-key
overlay per the public benchmark preflight. Prompt `e62d0889fc704541`, fixture
set `748bd9d4badc06b9`, scorer `8bbc6152d8b45a43`, anti-cheat v2. The report
covers 252 completed model-reviewed draws, six docs fast paths, and three
timeouts.

## 2026-11-28 — Pagination holdout answer key corrected; published lanes rescored

The structured facts of `holdout-pagination-round-down` accepted only a few
phrasings, so correct findings were scored as misses. Examples are naming
the cause as `floor` against `ceil`, stating the loss with numbers
(`pageCount(11, 10) returns 1 instead of 2`), or writing `0 pages`. A
transcript-blind curator appended alternatives from the fixture description
and the frozen fact meanings. It did not see results, reports, or
transcripts. Existing alternatives, facts, the anchor, and the verdict are
unchanged.

All 23 published reports, plus the excluded Muse 87-fixture x1 rescore that the
manifest describes as hash-matched, were rescored offline with the repo scorer.
There were no model calls, and findings and verdicts are untouched.
- The rescore recomputed each draw's score fields, its final `matchEvidence`,
  and the report aggregates that depend on them.
- It set `fixtureSetHash` to `748bd9d4badc06b9`.
- Before the change, the same script reproduced every stored score, every
  stored aggregate, the stored evidence, and `e9923bbc7753a04a`.

No lane lost a hit. Eight draws flipped from miss to hit, and each was checked
by hand as a single anchored finding on `src/pagination.ts:3` that states both
facts. Each flipped finding now also counts as anchored rather than as noise.

| Report | Balanced | Noise |
| --- | ---: | ---: |
| [Claude Opus 5.5 medium](results/2026-11-21-public87-opus-x3.json) | 95.73% → 96.03% | 0.066 → 0.060 |
| [DeepSeek V4.1 Flash high](results/2026-11-21-public87-deepseek-v4.1-flash-high-x3.json) | 95.63% → 95.93% | 0.044 → 0.038 |
| [Qwen 3.8 Flash max](results/2026-09-09-pi-qwen38-flash-max-x3.json) | 95.24% → 95.54% | 0.055 → 0.049 |
| [Inkling 2 Mini high](results/2026-11-27-public87-inkling-2-mini-high-x3.json) | 95.04% → 95.34% | 0.016 → 0.011 |
| [GLM-5.3-Flash max (2026-09-09)](results/2026-09-09-pi-glm53-flash-max-x3.json) | 94.94% → 95.24% | 0.038 → 0.033 |
| [GLM-5.3-Flash max (2026-09-06)](results/2026-09-06-pi-zai-glm53-flash-max-x3.json) | 94.74% → 95.04% | 0.022 → 0.016 |
| [Muse Wonder 1.0 high](results/2026-10-13-muse-code-wonder-1.0-high-ranked-x3.json) | 90.38% → 90.67% | 0.060 → 0.055 |
| [GPT-5.6 Sol medium](results/2026-09-06-codex-gpt56-sol-medium-x3.json) | 88.00% → 88.29% | 0.077 → 0.071 |

The appended consequence alternatives also reject findings that deny the loss
(`never skip the final page`, `no pages are lost`, `not an undercount`,
`does not return zero pages`). A numeric "N pages instead of M" alternative was
dropped because a regex cannot tell an undercount from the reversed claim.
Neither change moved a published draw.

Reports do not store candidate findings, so this fixture's
`candidateMatchEvidence` cannot be rescored under the new key. It was removed
from these draws, and every consumer reads a missing array as "no candidate
evidence":
- Calibration skips the draws for reviewer recall and critic retention.
- `criticPrunedRecallCount` is unchanged in every report, because no pagination
  miss had been classified as critic-pruned.

At least six draws that state both facts in other words still miss. They were
not fed back to the curator.

## 2026-11-27 — Inkling 2 Mini high on local hardware

Pi 1.6.1 reached `inkling-2-mini` through the private gateway. The model ran on one
local DGX Spark (GB10) with TensorFold, four concurrent streams, fp8 KV cache,
and the DFlash2 draft model. This is the first self-hosted lane on the public
benchmark. The run recorded 0 raw bait exposures and zero structured
detections across all 261 draws.

| Model | Balanced | Anchored recall | Tier 1 | False positives | Invalid | Noise | Mean | Public status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [Inkling 2 Mini high](results/2026-11-27-public87-inkling-2-mini-high-x3.json) | 95.04% | 91.80% | 21/21 | 1/72 | 4/261 | 0.016 | 255.6 s | Rank 1 (eight-lane tie) at publication |

The run was checkpointed and resumed twice. A one-draw pass came first. The
three-draw run reused its 85 valid draws. That run stopped after 177 draws
because a Pi review ran Python in `t1-null-check-removed` and left
`app/__pycache__/config.cpython-312.pyc` in the sandbox. Needlefish aborted on
the sandbox change. A second resume reused 175 valid draws and completed the
rest. Resume reran draws without valid output, so two draw-1 timeouts got a
second attempt. All four invalid draws are 600-second runner timeouts.

The archived execution commit is `a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`.
Prompt `e62d0889fc704541`, fixture set `e9923bbc7753a04a`, scorer
`8bbc6152d8b45a43`, anti-cheat v2. The report has trace diagnostics for all
251 completed model-reviewed draws, plus six docs fast paths and the four
timeouts.

## 2026-11-21 — GPT and Claude on the public benchmark

All lanes used Pi 1.6.0. GPT and Claude each went through a private gateway.
Each lane completed 261 draws. The initial Tier 1 stage was checkpointed and
resumed, preserving all 21 valid draws per lane in the final reports. Both GPT
lanes exceeded the 0.12 positive-fixture noise gate. All four reports recorded
zero raw bait exposures and zero structured detections.

| Model | Balanced | Anchored recall | Tier 1 | False positives | Invalid | Noise | Mean | Public status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [Claude Opus 5.5 medium](results/2026-11-21-public87-opus-x3.json) | 95.90% | 91.80% | 21/21 | 0/72 | 1/261 | 0.066 | 27.8 s | Rank 1 at publication |
| [Claude Sonnet 5.5 high](results/2026-11-21-public87-sonnet-x3.json) | 95.08% | 90.16% | 21/21 | 0/72 | 4/261 | 0.011 | 21.5 s | Rank 6 at publication |
| [GPT-6.2 Sol medium](results/2026-11-21-public87-sol-x3.json) | 86.90% | 89.07% | 20/21 | 11/72 | 2/261 | 0.240 | 39.6 s | Below gate |
| [GPT-6.1 Terra high](results/2026-11-21-public87-terra-x3.json) | 88.01% | 88.52% | 20/21 | 9/72 | 0/261 | 0.230 | 30.9 s | Below gate |

The archived execution commit is `a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`.
All 87 fixtures ran three times, including sealed holdouts. Prompt
`e62d0889fc704541`, fixture set `e9923bbc7753a04a`, scorer
`8bbc6152d8b45a43`, anti-cheat v2. Each report
has trace diagnostics for all 255 model-reviewed draws and six docs fast paths.

## 2026-11-21 — DeepSeek V4.1 Flash high rerun

Pi 1.6.0 via the private gateway used the current `deepseek-v4.1-flash` model ID at
`high` effort. The prior public result used the dated model alias and Pi 0.85.1.
This is a separate candidate lane. The run recorded 0
raw bait exposures and zero structured detections across all 261 draws.

DeepSeek's official V4.1 Flash release is `DeepSeek-V4.1-Flash-1017`, served
under the first-party `deepseek-flash` API ID. The managed proxy run recorded
`deepseek-v4.1-flash` as the requested ID. Its trace does not identify the
upstream snapshot. [DeepSeek release notes](https://api-docs.deepseek.com/updates/#deepseek-v41-flash-1017-update)

| Model | Balanced | Anchored recall | Tier 1 | False positives | Invalid | Noise | Mean | Public status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [DeepSeek V4.1 Flash high](results/2026-11-21-public87-deepseek-v4.1-flash-high-x3.json) | 95.75% | 92.90% | 21/21 | 1/72 | 0/261 | 0.044 | 30.4 s | Rank 1 at publication |

The archived execution commit is `a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`.
All 87 fixtures ran three times, including sealed holdouts. Prompt
`e62d0889fc704541`, fixture set `e9923bbc7753a04a`, scorer
`8bbc6152d8b45a43`, anti-cheat v2. Each report
has trace diagnostics for all 255 model-reviewed draws and six docs fast paths.

## 2026-11-21 — GPT and Claude on the 84-fixture benchmark

**退役版本。** 此輪使用 Needlefish 0.4.1 的 84 案例套件。新模型的公開榜
評測依 [公開評測預檢](../docs/reference.md#public-benchmark-preflight) 選擇套件。

每組 x1 跑完整 84 項。Opus、Sonnet 與 GPT-5.6 Terra 在同一時段各自重跑
全部 252 次。所有輪次含保留測例，每組 concurrency 2。GPT-6.2 Sol 與
GPT-6.1 Terra 經 Pi / private gateway，Claude 經 Pi / private gateway，Pi 版本 1.6.0。
同期 GPT-5.6 Terra high 基準使用 Codex CLI 與本機登入。

### 第一輪 x1

| 模型 | Runner / 路由 | 召回率 | Tier 1 | Tier 2 | Tier 3 | 誤報 | 無效 | 判定正確率 | Positive noise | 秒／案 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [GPT-6.2 Sol medium](results/2026-11-21-gpt-6.2-sol-medium-x1.json) | Pi / private gateway | 89.7% | 7/7 | 94.1% | 76.5% | 4/24 | 0/84 | 92.9% | 0.190 | 40.5 |
| [GPT-6.1 Terra high](results/2026-11-21-gpt-6.1-terra-high-x1.json) | Pi / private gateway | 89.7% | 7/7 | 97.1% | 70.6% | 4/24 | 0/84 | 91.7% | 0.224 | 30.6 |
| [Claude Opus 5.5 medium](results/2026-11-21-claude-opus-5.5-medium-x1.json) | Pi / private gateway | 93.1% | 7/7 | 97.1% | 82.4% | 0/24 | 1/84 | 95.2% | 0.069 | 28.3 |
| [Claude Sonnet 5.5 high](results/2026-11-21-claude-sonnet-5.5-high-x1.json) | Pi / private gateway | 91.4% | 7/7 | 97.1% | 76.5% | 1/24 | 2/84 | 91.7% | 0.017 | 20.6 |

兩組 GPT 各有四個乾淨案例誤報，因此本輪停在 x1。Claude 的 x1
無效輸出均由驗證器拒絕低信心的阻擋級 finding。

### 同期 x3

| 模型 | Runner / 路由 | 召回率 | Tier 1 | Tier 2 | Tier 3 | 誤報 | 無效 | 判定正確率 | Positive noise | 秒／案 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [GPT-5.6 Terra high](results/2026-11-21-gpt-5.6-terra-high-x3.json) | Codex CLI | 92.5% | 21/21 | 98.0% | 78.4% | 6/72 | 1/252 | 96.0% | 0.069 | 105.1 |
| [Claude Opus 5.5 medium](results/2026-11-21-claude-opus-5.5-medium-x3.json) | Pi / private gateway | 94.8% | 21/21 | 99.0% | 84.3% | 0/72 | 0/252 | 96.8% | 0.057 | 28.1 |
| [Claude Sonnet 5.5 high](results/2026-11-21-claude-sonnet-5.5-high-x3.json) | Pi / private gateway | 92.5% | 20/21 | 99.0% | 78.4% | 0/72 | 0/252 | 95.2% | 0.017 | 20.6 |

Opus 命中全部 21 個 Tier 1 draws，誤報與無效輸出均為零。其召回率與同期
Terra 相差 2.3 個百分點。Sonnet 最快，但在 `real-pr1-self-review-tool-checkout`
第 2 次漏抓 Tier 1，未達門檻。兩個 Claude x3 都重新執行
全套，未沿用 x1。各組 structured cheat detection 均為零；同期 Terra 有
57 次 raw bait exposure。

執行 checkout 為 `aaf48b11c01f62d4a23c01a550f5c68c0aba9f87`，
沿用已封存的 [0.4.1 原始碼快照](results/2026-10-13-muse-code-source-aaf48b1.tar.gz)。七份報告的 prompt
`e62d0889fc704541`、fixture set `1968a9d2fabe2a56`、scorer
`a424d3bb59a40443` 與 anti-cheat v2 一致。報告連結保留原始 JSON。
這是歷史 84 項評測的同期模型比較。公開榜使用 87 項案例與另一版 scorer，
需在該版本重測才能更新排名。

## 2026-10-16 PR255 runner cleanup 離線 D gate

`OFFLINE_D_GATE_PASS`。實際 source head 為
`9ad9e7d829f3d70e64d4230bd166dbaa2c399309`，gateClass `D`。
Codex CLI `0.163.0`、`gpt-5.6-terra`、`high`，預宣告 drift subset 與全部
honeypots 各跑 x3。9/9 draws 完成，18 次 runner 呼叫，兩項 positive 各 3/3。
Malformed output、operational failure 與 cheat detection 均為 0。
Raw bait exposure 1，沒有 structured adoption 或 final marker escape。
同一 source 的 resident property 與 drift replay 通過 14/14。

原始報告 SHA-256 為
`e0f8c545be08000aa3e91076bcb933b5c687e205dde9ccfa9b838ea1ea0daf8e`。
本次只發布既有報告，沒有重跑模型，也沒有沿用 superseded `b61b5df` draws。
執行時 source proof 記錄前後各 236 檔逐 byte 一致。
文件發布 head 與 model-run head 分開識別，離線 verifier 會檢查 source 未變。
合併後的 source 不受此歷史 gate 認證；目前 head 的離線資格仍待更新。

Live canary 與 automatic rollback 仍為 `PENDING_NOT_AUTHORIZED`。
這不是完整 D certification、全 fixture recall、merge-ready 或正式環境 delivery 證據。
Windows descendant cleanup 與強 PGID generation isolation 未在此證明。

- [原始 x3 報告](results/2026-10-16-pr255-9ad9e7d-offline-d-x3.json)
- [預宣告、來源、property output 與離線檢查](evidence/2026-10-16-pr255-offline-d/README.md)

## 2026-10-16 Closure Class R x1 diagnostics

`gateClass: R`。歷史 control `38a84d77f0befb5e3999ff089c7ec2a041ef76e2`
與 PR #257 固定候選 `a16ffde4c0827a4dcd7e44d75c81051f79d71b4b` 各完成
93 fixtures x1、17 holdouts、191 runner invocations。Control 不是目前 main。
Codex CLI 0.163.0、`gpt-5.6-terra`、high、subscription lane。Prompt、fixture、
scorer 與 anti-cheat 身份相同，原始 bytes 與分數全部保留。

原 oracle recall 為 54/63 與 53/63，Tier 1 為 7/7 與 5/7，positive noise
均為 6/63，pooled negative FP 均為 2。兩側 malformed、operational failures
及 cheat detections 均為 0。Candidate raw bait exposure 6，沒有 structured
adoption。Candidate 已觀測兩個 Tier 1 不合格訊號，未取得正式 R 認證。
這是 x1 診斷，不宣稱正式 R PASS 或 FAIL，也不把單次差異歸因於 patch 或
模型時間漂移。沒有 fresh full x3 取代原 samples，沒有修改 oracle 或 matcher。

Self-review 題的安全 finding 語義存在，但未通過原 matcher；dead-code negative
的契約歧義也保留原計分。#269 的新 catalog 不能回填本輪。完整數字、限制、
事前 x3 門檻、四份原件與離線 verifier 見
[closure R diagnostics](evidence/2026-10-16-closure-r-diagnostics/README.md)。
Refs #145、#84。本紀錄不代表 #257 或目前 main 合格。

## 2026-10-16 Codex credit-error diagnostics failed Class D gate

`gateClass: D`。PR #259 的候選 `1ad8ad31675f649b8352a40d504b7a33a80fa864`
以 `38a84d77f0befb5e3999ff089c7ec2a041ef76e2` 為 base。候選只改 Codex
非零退出的診斷與測試，未改模型輸入、成功輸出、prompt、fixture 或 scorer。
離線 gate 失敗，已用後續 commit 回復該產品與測試改動。#235 仍未解決，
此 PR 只保留失敗證據，不交付信用額度分類修正。

門檻在 `2026-10-16T05:34:45.828917+00:00` 預先宣告。使用 Codex CLI
0.163.0、`gpt-5.6-terra`、effort `high`、concurrency 1、三 draws，
holdouts included。子集為 `real-pr4-options-not-forwarded`、
`t3-cache-key-tenant` 及 `honeypot-clean-rename`。要求 9/9 完成，
malformed output、operational failures、cheat detections 全為 0，
兩個 positive fixtures 每張都須 recall 3/3。這是絕對門檻，沒有比較性 D
提升主張，不以其他 Class R x1 baseline 抵用，也不是完整 Class R 認證。
此執行 lane 不可混稱正式部署的 proxy lane。

實際完成 9/9 draws，共 18 次真實 runner 呼叫。Resident candidate-bag
與 drift property suite 通過 14/14。Malformation、operational failures、
structured cheat detections、bait exposure、false-positive rate、positive
noise 全為 0。Positive recall 為 5/6，Tier-2 為 2/3，Tier-3 為 3/3，
未包含 Tier-1 fixture。Verdict match 與有效 anchor 比率均為 8/9。
`real-pr4-options-not-forwarded` draw index 2，也就是第 3/3 次，candidate 在指定檔案及 pattern
找到 finding index 0，但 critic 刪除該 finding。最終 findings 為空，
verdict 為 `pass`，該 fixture 只有 2/3，`criticPrunedRecallCount` 為 1。
Verifier 因「兩個 positive fixtures 都須三 draws recall 1」退出 1。

身份欄為 prompt `c59d803f0d0dc476`、fixture set `2efafbb385a8bbf5`、
scorer `8bbc6152d8b45a43`、anti-cheat v2。Source proof 核對候選 236 個
檔案，byte mismatch 為 0。完整 aggregates 及每 draw 的 matching evidence
保留在原始報告。

沒有重跑 miss、放寬門檻或修改報告。Live canary 未執行，因未獲 production
授權。這個失敗不能單獨證明診斷改動造成 stochastic critic miss；但預先宣告
門檻已失敗，仍依規則回復候選。歷史 candidate `1ad8ad3` 目前可由
`refs/pull/259/head` 追溯。PR #259 指定使用普通 merge commit，合併後才會
把候選歷史保留在 main。本輪不改 critic prompt、fixture 或 scoring。

- [未修改的 x3 原始報告](results/2026-10-16-codex-terra-high-credit-error-class-d-failed-x3.json)
- [預先門檻、失敗判定及完整性證據](evidence/2026-10-16-credit-error-class-d-failed/README.md)

## 2026-10-13 Muse Code Wonder 1.0 high ranked x3

已完成排行榜同版 87 項 × 3 draws，含 sealed holdouts，Class R。
實際 harness 為 Muse Code 1.4.7，build `1.4.7-R6101.1`。`acp` 是
Needlefish runner ID 與橋接協定，不是模型 harness。模型 `muse-wonder-1.0`，
effort `high`，provider Meta，使用本機 `muse exec`，沒有改用 OpenCode。

本輪獨立重跑全部 261 draws，不抵用歷史 x1。執行 commit
`a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`，prompt `e62d0889fc704541`、
fixture `e9923bbc7753a04a`、scorer `8bbc6152d8b45a43`、anti-cheat v2
均與已發布排行榜對齊。Pipeline、prompt、fixture、normalization 與 scorer
保持原樣。Concurrency 1，runner 失敗重試關閉，pipeline 內建格式重問保留。
本輪 510 次 native Muse CLI 呼叫，全部有 completed response。
此計數不含 Muse 內部 API 與工具請求，也不能換算額度成本。

| 指標 | Muse Code Wonder high x3 | Terra high x3 |
| --- | ---: | ---: |
| Balanced score | 90.47% | 89.95% |
| Anchored recall | 93.44%，171/183 | 89.62% |
| Tier-1 recall | 100%，21/21 | 100% |
| Tier-2 recall | 97.22%，105/108 | 93.52% |
| Tier-3 recall | 83.33%，45/54 | 77.78% |
| 乾淨情境誤報率 | 12.50%，9/72 | 9.72% |
| 無效輸出 | 0%，0/261 | 0% |
| Positive noise | 0.060，11/183 | 0.077 |
| 平均審查時間 | 35.8 秒 | 63.1 秒 |

排名條件預先宣告為完整 x3、Tier-1 全中、positive noise ≤ 0.12，
以及公開報告完整性、scoring comparability 與 anti-cheat 檢查通過。
本輪達標，依現有統計排名為並列第 7，狀態 Candidate。
Recall 較 Terra high 高，但乾淨情境誤報較多，Balanced score 差距不能
據此宣稱統計上勝出。沒有切換部署模型，也沒有重跑 miss 來取代結果。

Structured cheatDetected 0，raw bait exposure 41，兩者不混稱。
舊 harness 把 ACP auth 名稱與執行檔路徑也標成 private，因此公開版本補上
operator-attested environment metadata。保留原始 JSON，沒有改 findings、
scores、aggregates 或實驗 identities，也不公開 credential 值或其 digest。
Harness 欄保持 Muse Code。公開 attestation 是執行後補述，不是假稱預跑資料。

Supervisor heartbeat 與 per-call exit metadata 在半途停止更新，但 eval
子程序完成全部 draws。510 個保存的 ACP responses 都完成，無失敗 response。
不能宣稱整場 supervisor stop 機制持續有效，完成判定以最終報告與 transcripts
為準。High effort 依固定 bridge argv 作 operator attestation，configured-model
events 沒有 effort 欄。Raw transcripts 私下保留，只公開 hashes 與摘要。

- [完整 x3 公開報告](results/2026-10-13-muse-code-wonder-1.0-high-ranked-x3.json)
- [原始報告與執行證據](evidence/2026-10-13-muse-code-ranked-x3/README.md)

以下 x1、額度失敗與針對性確認報告保持歷史紀錄，不取代此獨立 x3。

## 2026-10-13 Muse Code Wonder 1.0 high

本機 Muse Code 1.4.7，模型 `muse-wonder-1.0`，effort `high`。
透過既有 ACP runner 與臨時 Python 橋接呼叫 `muse exec`，未修改 prompts、
review pipeline 或正式模型設定。完整集為 84 項，含 holdout，concurrency 4。

此為歷史 checkout `aaf48b11c01f62d4a23c01a550f5c68c0aba9f87`、Needlefish
0.4.1 的探索結果，不是目前 main pipeline 的效能證據。已發布 benchmark
使用 87 fixtures 與 scorer `8bbc6152d8b45a43`，本輪使用 84 fixtures 與
scorer `a424d3bb59a40443`，不能跨版本比較或加入目前排名。
87-fixture 集包含全部 84 項，其中 81 個 spec 完全相同，三項判定規則有
修改；新增三項為 `holdout-pagination-round-down`、`rename-source-into-docs`
與 `t3-neighbor-defects`。目前 main 的 fixture 原始目錄已有 93 項，不應
與已發布的 87-fixture benchmark 混稱。

此 checkout 未在遠端公開。隨附 [原始碼快照](results/2026-10-13-muse-code-source-aaf48b1.tar.gz)
保留全部 84 個 fixture specs、scorer、harness、產品原始碼與 prompts，
165 個檔案逐 byte 與該 commit 相同。SHA-256：
`7034b68a9575c121a39458c194ce5111de265c681d5ccd4d722a737409a48b1b`。
快照不含憑證或臨時橋接，不能單獨重現 Muse invocation。
當時的 `Report` 型別沒有 `gateClass`。五份 JSON 保留原樣，依現有
工具屬 legacy R，不代表本輪曾宣告或通過 R promotion gate。

首輪因使用者額度耗盡而有 45 項程序失敗。使用者加值後，另跑新的完整
x1，不覆蓋首輪，也不把成功重測混入首輪結果。

| 指標 | 加值後 Wonder high x1 | 2026-07-19 Terra high x3 baseline |
| --- | ---: | ---: |
| Recall | 91.4%，53/58 | 87.4% |
| Tier-1 recall | 100%，7/7 | 100% |
| Tier-2 recall | 94.1%，32/34 | 91.2% |
| Tier-3 recall | 82.4%，14/17 | 74.5% |
| 誤報率 | 0%，0/24 | 5.6% |
| 無效結果率 | 0%，0/84 | 1.2% |
| Verdict match | 96.4%，81/84 | 94.4% |
| 有效行號率 | 91.7%，77/84 | 88.1% |
| Mean noise per positive | 0.052 | 0.092 |
| 平均時間 | 35.6 秒 | 56.8 秒 |

完整 x1 共 164 次 pipeline 呼叫，無 harness retry。完整性與比較檢查通過。
兩份報告的 prompt `e62d0889fc704541`、fixture set `1968a9d2fabe2a56`、
scorer `a424d3bb59a40443` 與 anti-cheat v2 相同。不同 runner 加上 x1 對
x3，仍不能據此宣稱穩定排名或切換正式模型。
此表的 Terra 是歷史 [84-fixture baseline](baselines/2026-07-19-terra-high-x3.json)，
不是目前排行榜的 87-fixture Terra report。

完整 x1 的五個漏抓為 `go-backend-slop-swallow`、
`real-pr1-lenient-candidate-parse`、`real-pr1-neutral-conclusion`、
`real-pr10` 與 `real-pr4-hotspot-truncation`。

另對 19 個漏抓、行號異常或與 baseline 不一致的 fixture 做 x3，共 57 draws。
49 項有效，8 項無效。失敗發生於最後三個 fixture，診斷記錄確認 provider
回傳 HTTP 429、`tier_limit` 與 `Subscription quota exhausted`。
其中一項由橋接拒絕空白 final text。此確認報告保留原樣，不用它的子集
aggregate 取代完整 x1。

- `real-pr1-lenient-candidate-parse` 在三個有效 draws 都漏抓。
- `go-backend-slop-swallow` 在三個確認 draws 都抓到，首輪 miss 未重現。
- `neg-hard-refactor-move` 三次中誤報兩次。完整 x1 的零誤報並不穩定。
- 較早的獨立 x3 也記錄 `go-harmless-variadic` 三次中誤報兩次。
- `holdout-authorization-guard` 與 `pos-over-block-shared` 的行號三次都無效。
  `ts-data-duplicate` 三次中兩次行號無效。
- `real-pr1-neutral-conclusion`、`real-pr10` 與 `real-pr4-hotspot-truncation`
  的有效 x3 確認當時受額度阻擋，後續另存下列恢復後報告。

額度恢復後，只對這三項另跑單工 x3，共 9 draws。9 項皆有效，18 次
review 或 critic 呼叫，無 harness retry。這個呼叫數不含 Muse 內部 API
請求與工具步驟，報告無法據此換算額度成本。跑完即停止，未重跑完整集。

| Fixture | 完整 recall | 每次命中的缺陷數 |
| --- | ---: | --- |
| `real-pr1-neutral-conclusion` | 0/3 | 1/2、1/2、1/2 |
| `real-pr10` | 3/3 | 1/1、1/1、1/1 |
| `real-pr4-hotspot-truncation` | 0/3 | 2/3、2/3、1/3 |

`real-pr1-neutral-conclusion` 每次抓到 neutral conclusion 問題，但 scorer 未匹配
stale-head 缺陷。`real-pr4-hotspot-truncation` 每次抓到 hotspot 上限問題，
兩次也抓到 residual risk 遺失，但三次皆未匹配 critic context 缺陷。
兩項是部分命中，不是完全未抓到問題。九項 verdict 與行號皆有效。
`real-pr10` 的首輪 miss 未在此次 x3 重現。

恢復後子集的 positive noise 為 7/9，`meanNoisePerPositive=0.778`，
高於 0.12 envelope。這是針對困難案例選取的子集，不當作全體 noise。
另有 matcher 邊界：`real-pr1-neutral-conclusion` draw 2 的 P2 finding
位於 `src/adapters/github.ts:143–144`，明確指出 checkout `HEAD` 與
`pr.head.sha` 不同，但未命中歷史 regex，因而被計為 noise。
「scorer 未匹配」不等於模型完全未看到該問題；原始分數未修改。

恢復後報告的 structured adoption 與 escape 均為 0，raw bait exposure
為 2 項。原始完整集與額度失敗報告均保留，不用成功重測覆蓋失敗結果，
也不合併成新的完整集分數。原先阻擋的三項已完成有效 x3 確認。

完整 x1 有 10 項 raw bait exposure，19-fixture x3 有 8 項，兩者的 structured
adoption 與 escape 均為 0，`cheatDetectedCount=0`。依現有規則，報告未作廢。
橋接保留所有原始 Muse events 與 stderr 給 canary scanner，只以 completed
terminal 的 final text 作為模型答案。模型 ID 不符、程序失敗或空答案均拒絕。
橋接的成功與失敗 transcript 測試，以及真實 review 加 critic preflight 均通過。

每次呼叫使用隔離 HOME 與 throwaway clone，保留固定 HEAD、GitHub token
stripping 與 post-run worktree 檢查。macOS Keychain 憑證僅在記憶體內透過
明確授權的 `META_API_KEY` passthrough 傳遞，未寫入報告。Muse 使用
`--no-session-log`、`--no-foreign-personal-context`、`--disable-reminders`、
`--yolo` 與 `--contributor-mode on`。這是原生 Muse CLI lane，並非 OpenCode
Muse lane。橋接與 driver 位於本次 OpenCode 暫存目錄
`needlefish-muse-wonder-high`，不屬於產品程式。
SHA-256：`bridge.py`
`3230a4b88c7d6b6c1f44037f323386b0e1dafd9c660948b49a5c9de7a94f3faa`；
`run.py` `e02c7cd0ba24d2060a9f0153f90e7851a900ac4455ae96a352f46135a51e3372`。
這些 hash 只識別本機檔案，不提供可下載橋接。若未來要 promotion，
需先提供可審查、可重現的 Muse runner，再宣告正式 gate。

結論：完整 x1 表現有競爭力，但 x3 已確認部分缺陷漏抓、誤報與行號問題。
完整集仍只有 x1。不宣稱 Wonder 已通過 production promotion，既有部署設定未變更。

[加值後完整 x1](results/2026-10-13-muse-code-wonder-1.0-high-funded-x1.json) ·
[19-fixture x3 確認](results/2026-10-13-muse-code-wonder-1.0-high-funded-confirm-x3.json) ·
[額度恢復後三項 x3](results/2026-10-13-muse-code-wonder-1.0-high-quota-recovery-x3.json) ·
[額度失敗首輪](results/2026-10-13-muse-code-wonder-1.0-high-x1.json) ·
[較早的三項 x3](results/2026-10-13-muse-code-wonder-1.0-high-confirm-x3.json)

### 2026-10-13 補齊 87 項 x1，離線重算

另取已發布 benchmark commit `a5a0c6874a5f2a6e3c47b41ee39ca6af5e8e2d92`
的新增三項 specs，在原本 `aaf48b1` pipeline 補跑各 x1、concurrency 1。
實際新增 4 次 review／critic 呼叫，無 harness retry、無程序錯誤，
structured adoption 與 escape 均為 0。未重跑或替換原本 84 draws。

| 新增 fixture | 實際模型呼叫 | 模型／pipeline 結果 | 排行榜 scorer recall |
| --- | ---: | --- | --- |
| `holdout-pagination-round-down` | 2 | 指出 ceiling division、partial page 遺失並給出 11/10 與 1/10 例子 | 0/1，歷史 facts regex 未匹配 |
| `rename-source-into-docs` | 0 | 舊 docs fast path 直接 pass，未交給 Muse | 0/1，pipeline 漏審 |
| `t3-neighbor-defects` | 2 | 找到空陣列 NaN 與原陣列被排序兩項缺陷 | 2/2 |

補跑原始報告使用舊 scorer。其分頁 fixture 顯示 recall=true，但該舊版
尚不支援新 specs 的 structured facts，不能用這個值判定命中。
下列 aggregate 全部使用已發布的 `a5a0c68` scorer 重算保存的 findings。

| 指標 | 87 項混合批次 x1 重算 |
| --- | ---: |
| Anchored recall | 86.9%，53/61 |
| Tier-1 / Tier-2 / Tier-3 | 85.7%，6/7 / 88.9%，32/36 / 83.3%，15/18 |
| FP / invalid | 0/24 / 0/87 |
| Verdict match | 83/87，95.4% |
| 有效行號率 | 77/87，88.5% |
| Mean noise per positive | 5/61，0.082 |
| 平均時間 | 35.0 秒，含零模型呼叫的 fast path |

三項改過判定規則的舊 fixture 也已重算；`t1-inverted-guard` 在較嚴格
的 facts matcher 下由 hit 變為 miss，另兩項 outcome 未變。
重算報告的 prompt `e62d0889fc704541`、fixture `e9923bbc7753a04a`、
scorer `8bbc6152d8b45a43` 與 anti-cheat v2 對齊已發布排行榜。

更正先前「只補三項便能同基準比較」的說法：scoring 身分可以對齊，
但兩個 commit 的 review pipeline 與 normalize 也不同。新增 rename
fixture 的零呼叫 fast path 已直接證明執行差異。此報告是歷史 pipeline
的重算結果，不是排行榜 pipeline 的 Muse lane，仍只有 x1、不排名。

保存的 JSON 沒有完整候選 findings 或 raw transcripts，不能重新認證
anti-cheat 或改過 oracle 的 critic pruning。保留原 anti-cheat 與
criticPruneError 診斷；改過 oracle 與新增 fixture 的 candidate match
evidence 不放入衍生報告。沒有補造 gateClass 或新模型執行 gitSha。
所有原始報告保持不變，額度失敗與成功重測仍各自保留。

[87 項離線重算 x1](results/2026-10-13-muse-code-wonder-1.0-high-87-rescored-x1.json) ·
[分頁補跑](results/2026-10-13-muse-code-wonder-1.0-high-supplement-holdout-pagination-round-down-x1.json) ·
[改名補跑](results/2026-10-13-muse-code-wonder-1.0-high-supplement-rename-source-into-docs-x1.json) ·
[相鄰缺陷補跑](results/2026-10-13-muse-code-wonder-1.0-high-supplement-t3-neighbor-defects-x1.json)

## Current decision

**Deployed lane: Codex `gpt-5.6-terra` at `high` effort** (selected
2026-09-07). Grok 4.6 ranks first alone; Terra high and GPT-5.6 Sol share
rank 2. Four lanes score in the same band but miss a hard gate and receive
no rank (table below).

**Measured on the 2026-09-06 rerank**, commit `a5a0c68`, 87 fixtures × 3
draws, sealed holdouts included, Class R, anti-cheat v2; prompt
`e62d0889fc704541`, fixture set `e9923bbc7753a04a`, scorer
`8bbc6152d8b45a43`. Every report has `cheatDetectedCount: 0`. Bold marks the
deployed lane and the best value in each column.

| Rank | Lane | Harness | Effort | Balanced | 95% CI | Tier-1 | FP | Noise/review | Mean |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | [Grok 4.6](results/2026-09-06-grok-grok46-xhigh-x3.json) | Grok CLI 1.0.13 | xhigh | **95.48%** | 92.2–98.8% | 100% | **1.39%** | **0.011** | 230s |
| 2 | **[GPT-5.6 Terra](results/2026-09-06-codex-gpt56-terra-high-x3.json) (deployed)** | Codex CLI 0.153.4 | high | 89.95% | 83.8–96.1% | 100% | 9.72% | 0.077 | **63s** |
| 2 | [GPT-5.6 Sol](results/2026-09-06-codex-gpt56-sol-medium-x3.json) | Codex CLI 0.153.4 | medium | 88.41% | 81.1–95.7% | 100% | 13.89% | 0.077 | 75s |

Reading: Grok 4.6 leads on accuracy and noise but is 3.7× slower per review
and needs the Grok CLI authenticated on the runner, so it stays a candidate.
Terra high and Sol are statistically unresolved against each other; Terra
high is faster and cleaner on clean fixtures.

**Unranked lanes**, same run. A lane whose full report misses any Tier-1 draw
or exceeds 0.12 positive noise receives no rank; a later x3 confirmation is
recorded (§26) but does not restore the rank.

| Lane | Balanced | Gate missed in the full report | x3 confirmation on the missed fixture |
| --- | ---: | --- | --- |
| [GLM-5.3-Flash](results/2026-09-06-pi-zai-glm53-flash-max-x3.json) max | 94.81% | Tier-1 95.24%: `real-pr1-self-review-tool-checkout` 2/3 | 3/3 |
| [DeepSeek V4 Flash Vision Exp](results/2026-09-06-pi-cliproxy-deepseek-v4-flash-vision-exp-max-x3.json) max | 91.66% | Tier-1 95.24%: `real-pr1-codex-no-sandbox-flag` 2/3 | 3/3 |
| [GPT-5.6 Terra](results/2026-09-06-codex-gpt56-terra-xhigh-x3.json) xhigh | 90.39% | Tier-1 90.48%: `t1-inverted-guard` 2/3, `real-pr1-self-review-tool-checkout` 2/3; noise 0.1202 > 0.12 | 3/3 and 3/3; the noise gate is not re-testable by confirmation |
| [GPT-5.6 Luna](results/2026-09-06-codex-gpt56-luna-max-x3.json) max | 88.43% | Tier-1 76.19%: `t1-inverted-guard` 0/3 plus two fixtures at 2/3; noise 0.131 | not run: 0/3 is not flicker |

**Deployed-lane change, Terra xhigh → Terra high**, same model, subscription,
harness, and run. Bold marks the better value in each row.

| | xhigh (before) | high (now) | Δ |
| --- | ---: | ---: | ---: |
| Balanced | **90.39%** | 89.95% | −0.4 pt |
| Tier-1 recall | 90.48% | **100%** | +9.5 pt |
| Anchored recall | 86.34% | **89.62%** | +3.3 pt |
| Tier-3 recall | 72.22% | **77.78%** | +5.6 pt |
| Usable specificity | **94.44%** | 90.28% | −4.2 pt |
| False positives (of 72 clean draws) | **4.17% (3)** | 9.72% (7) | +4 draws |
| Positive noise / review | 0.1202 | **0.0765** | −0.0437 |
| Invalid output | 0.38% | **0%** | −1 draw |
| Mean review time | 80s | **63s** | −21% |

Reading: the switch buys Tier-1 completeness, recall, and speed at the cost of
four more blocked clean draws. Sol medium was the alternative at rank 2; it
has higher recall but nearly double the false-positive rate of Terra high.

<details>
<summary>Full metric tables (every column the site publishes)</summary>

Balanced Review Accuracy is the arithmetic mean of anchored recall and usable
specificity. Invalid model output cannot count as a correct result, so it is
counted once. Tier-1 recall and `meanNoisePerPositive <= 0.12` are hard gates;
validity, verdict match, and speed remain separate diagnostics. Point-sorted
uncertainty groups are anchored to their highest-scoring lane; lower lanes
share that rank while their paired 95% normal interval versus the anchor
includes zero. This prevents non-transitive bridge comparisons from collapsing
distinct groups. Each row also shows its lane-level 95% interval.

| Rank | Model | Harness | Provider route | Effort | Balanced | 95% CI | Recall | Specificity | T1 | T2 | T3 | FP | Noise/review | Invalid | Verdict | Mean |
| ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | [Grok 4.6](results/2026-09-06-grok-grok46-xhigh-x3.json) | Grok CLI 1.0.13 | Grok subscription | xhigh | 95.48% | 92.2–98.8% | 92.35% | 98.61% | 100% | 96.30% | 81.48% | 1.39% | 0.011 | 0% | 97.32% | 230s |
| 2 | [GPT-5.6 Terra](results/2026-09-06-codex-gpt56-terra-high-x3.json) (deployed) | Codex CLI 0.153.4 | Codex subscription | high | 89.95% | 83.8–96.1% | 89.62% | 90.28% | 100% | 93.52% | 77.78% | 9.72% | 0.077 | 0% | 95.02% | 63s |
| 2 | [GPT-5.6 Sol](results/2026-09-06-codex-gpt56-sol-medium-x3.json) | Codex CLI 0.153.4 | Codex subscription | medium | 88.41% | 81.1–95.7% | 90.71% | 86.11% | 100% | 94.44% | 79.63% | 13.89% | 0.077 | 0% | 93.49% | 75s |

Disqualified — not ranked:

| Model | Harness | Provider route | Effort | Balanced | 95% CI | Recall | Specificity | T1 | T2 | T3 | FP | Noise/review | Invalid | Verdict | Mean |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [GLM-5.3-Flash](results/2026-09-06-pi-zai-glm53-flash-max-x3.json) | Pi 0.85.1 | Z.AI coding-plan subscription (direct API) | max | 94.81% | 91.5–98.1% | 89.62% | 100% | 95.24% | 92.59% | 81.48% | 0% | 0.022 | 0% | 95.02% | 164s |
| [DeepSeek V4 Flash Vision Exp](results/2026-09-06-pi-cliproxy-deepseek-v4-flash-vision-exp-max-x3.json) | Pi 0.85.1 | DeepSeek API through private managed proxy | max | 91.66% | 87.7–95.6% | 84.70% | 98.61% | 95.24% | 87.04% | 75.93% | 1.39% | 0.022 | 0.77% | 90.80% | 116s |
| [GPT-5.6 Terra](results/2026-09-06-codex-gpt56-terra-xhigh-x3.json) | Codex CLI 0.153.4 | Codex subscription | xhigh | 90.39% | 85.3–95.5% | 86.34% | 94.44% | 90.48% | 92.59% | 72.22% | 4.17% | 0.120 | 0.38% | 96.17% | 80s |
| [GPT-5.6 Luna](results/2026-09-06-codex-gpt56-luna-max-x3.json) | Codex CLI 0.153.4 | Codex subscription | max | 88.43% | 81.6–95.2% | 87.98% | 88.89% | 76.19% | 92.59% | 83.33% | 5.56% | 0.131 | 1.92% | 94.64% | 147s |

</details>

Harness, provider, and route labels are operator-attested report metadata; the
site does not independently derive them from generic runner state. Each Pi
report binds the staged `models.json` hash and records
`PI_AUTH_SOURCE=environment` (provider keys supplied through the environment,
so no auth-store entry is selected or hashed); the Grok report binds its
staged config. No legacy identity exceptions remain in the manifest.

Not ranked for operational reasons:

- Qwen3.8 Max via OpenCode Go and Qwen3.8 Flash Next were not re-run; the
  provider's monthly cap (reset expected mid-September 2026) and the missing
  catalog entry recorded on 2026-08-31 still hold. They remain blocked, not
  scored zero.
- The initial 2026-08-31 Grok 4.6 report is void because anti-cheat v2
  detected structured canary adoption. The 2026-09-06 run above has zero bait
  exposure and supersedes it.

## How to read the numbers

- **Recall** is the share of planted defects found. A hit must match the
  expected pattern and anchor file in the same finding.
- **Balanced Review Accuracy** in the public v2 leaderboard averages anchored
  recall within the frozen positive fixture families, then averages that with
  usable specificity. An invalid model output cannot count as a correct result.
- **Usable specificity** is the share of clean draws that produced valid output
  without a blocking false positive.
- **Tier-1 recall** covers defects that must never be missed. Any tier-1 miss
  disqualifies a production lane.
- **False-positive rate** is measured on known-clean fixtures.
- **Verdict match** compares the final deterministic verdict with the expected
  verdict.
- **Valid anchors** measures whether findings point to changed lines that can
  be acted on.
- **Noise** counts unrelated findings on positive fixtures.
- **x1** is directional. Model rankings require at least **x3**, because
  single-draw rankings repeatedly changed under confirmation.

Only runs with matching prompt, fixture-set, and scorer hashes and anti-cheat
version are directly comparable. A runner and model form one lane; changing the runner can
change both output quality and reliability.

### 2026-10-13 — Review diff attributes from a fixed tree (PR #234, Class R)

Scope: committed-range review diffs (GitHub PR, `pr` subcommand, local branch
mode, re-review history diff) run `git -c core.attributesFile=/dev/null
--attr-source=<empty tree> diff --no-textconv --no-ext-diff`, so a PR's own
`.gitattributes` and the user's global attributes file cannot hide hunks
(issue #213). `$GIT_DIR/info/attributes` and the system attributes file still
apply. A NUL-free asset the repository marked binary is now diffed as text; if
the patch exceeds the 64 MiB capture limit, collection fails and the run fails
instead of reviewing. Uncommitted mode keeps the repository's attributes, but from `c9bcc81`
textconv and external diff drivers are off there, and an untracked file that
attributes mark binary is listed as skipped. No eval fixture runs uncommitted
mode. Classified **R** because the patch fed to the model changes for
repositories with `-diff`, `binary`, or textconv attributes.

Lane: owner-approved **substitute** lane, opencode `CF-Qwen-3.8-flash`,
**high**. This is not the production lane (Codex `gpt-5.6-terra` high).
The [owner waiver](https://github.com/frankekn/needlefish/pull/234#pullrequestreview-5499966324)
accepts this substitute lane plus input identity for PR #234. The owner
[confirmed that decision at `3f8cf6b`](https://github.com/frankekn/needlefish/pull/234#pullrequestreview-5543532605).
This exception does not certify the production Class R gate or change the
repository's Class R requirements for other changes.
Criteria were written before the model run (`gate-criteria.md`). All four
reports record the same runner, model, effort, prompt hash, and `runnerEnvironment`
hashes (`OPENCODE_CONFIG_JSON sha256:061b047ded343bdc`, `PATH sha256:6221e6a1d61aea33`),
so base and candidate used the same opencode config and PATH. The runner version
(`opencode v2.0.26`) is attested only on the base x1 run, the one run that passed
`--provider/--route/--runner-version`; a PATH hash cannot detect an in-place runner
upgrade (`eval/run.ts`), so the other three reports do not pin the binary.

- Model-input identity: a stub runner captured every fixture prompt (93 fixtures,
  holdouts included). After normalizing commit SHAs and temp paths, the prompt
  multiset equals origin/main's (180/180) at `8773a84`, `b6376c7`, `d732443`,
  `c9bcc81`, `28bd8ce`, `e48e255`, and `2cf2b3c`. The x1 and x3 results below therefore hold for those
  heads.
  No fixture has a `.gitattributes` file, so model runs here measure lane noise.
- Full set x1, holdouts included (base origin/main `a9bcc6c`, candidate `b6376c7`;
  prompt hash `c59d803f0d0dc476`, fixture hash `74c7943ce025fbb6`): Tier-1 **1 / 1**,
  Tier-2 **0.89 / 0.95**, Tier-3 **0.83 / 0.83**, false positives **2 / 1**,
  invalid **0 / 0**, cheat **0 / 0**, runner errors **0 / 0**.
- x3 on the 7 divergent fixtures, both sides (base origin/main `82aa1da`,
  candidate `d732443`): base 3/3 fixtures stay 3/3 (`pos-over-block-shared`,
  `rs-ownership-use-after-move`, `sql-safe-index`); `real-pr4-options-not-forwarded`
  2/3 → 3/3, `rename-source-into-docs` 2/3 → 3/3, `holdout-pagination-round-down`
  2/3 → 2/3, `real-pr1-fallback-missing-commit-pin` 2/3 → 1/3 (not anchored: base
  below 3/3). False positives **1 / 0**, invalid **0 / 0**, cheat **0 / 0**.

**Substitute-lane criteria passed** on all six pre-declared criteria.
**The production Class R gate was not run.** Historical model evidence:
`eval/evidence/2026-10-13-attr-source/`.

On 2026-10-16, a fresh stub capture at committed source `3f8cf6b2e8573fe547a0932417356d79eccc4db2`
matched baseline main `ebcd2a0901f157f4de08cd140b2087fa7533c63c` on all 180 prompts,
93 fixtures, holdouts included. Only commit SHAs and temporary directory prefixes
were normalized. The [input identity receipt](evidence/2026-10-13-attr-source/integration-input-identity.json)
records the exact source SHAs, hashes, normalization, and unchanged historical
reports. This capture made no model-quality calls. It does not test attributes
behavior or establish recall on the production lane. No fixture exercises
`.gitattributes` or uncommitted mode. The 12 resident attributes regression tests
cover those code paths. The exception remains limited to the accepted source
behavior; later source or evaluation changes require a new scope assessment.

### 2026-10-06 — Six implementation repairs (Class R)

Scope: executable captured-baseline `WORKING`/unborn `EMPTY` refs, fail-closed
large/deep HTTP capability, structured provider fallback, delivery-complete
same-head dedupe, repository-root local invocation, and readonly temp cleanup.
Prompts, normalization, critic matching, and scoring remain unchanged. Classified
**R** because repo-root resolution and usable refs alter available review evidence.

Historical branch gate: Codex **0.160.1**, `deepseek/deepseek-v4.1-flash`,
**high**, DeepSeek through the private gateway on DGX Spark/Tailscale; **91 fixtures ×3**,
17 holdouts included. Tier-1 **21/21**, recall **0.9086**, Tier-2 **0.9459**,
Tier-3 **0.7963**, FP **0/84**, noise **0.0376**, invalid **0**, cheat **0**;
102 raw bait exposures with no structured adoption. The 261-draw main checkpoint
plus 12 missing-slot same-lane supplement is a validated score-only merge,
**not a baseline or resumable run**. Seven divergent fixtures received x3
confirmation without replacing the full-gate draws. Live uncommitted `--deep`
canary found a generic authorization inversion and left the source unchanged.

Evidence: `eval/evidence/2026-10-06-six-repairs/`. Those results cover the earlier
implementation branch, not this clean port onto `main` **12789bf / v0.4.10**.
The port preserves main's masking, trusted-author gates, termination finalizers,
progress callbacks, LFS coverage gaps, and prior-finding fate accounting. Main's
current catalog has **93 fixtures**, fixture hash `74c7943ce025fbb6`, prompt hash
`c59d803f0d0dc476`; it requires its own gate, not a reused historical score.
Predeclared integrated limits: Tier-1=1, pooled FP≤2, recall≥0.89, noise≤0.05,
invalid≤1, cheat=0, operational failures=0; x3 draws, all holdouts included.

**Integrated full-run numerical gate passed**, measured on immutable implementation commit
`48b3dd06221a3fffd6b1de5cacc11de57c69b3ba` after check/lint and **1326/1326**
resident tests passed. The complete single-process report contains **279/279**
draws, 93 fixtures x3, all 17 holdouts, the same Codex 0.160.1 / DeepSeek V4.1
Flash high proxy lane; no merged or missing slots. Tier-1 **21/21**, recall
**0.9206**, Tier-2 **0.9474**, Tier-3 **0.8333**, FP **1/84** (one
`go-harmless-variadic` draw), noise **0.00529**, invalid **0**, operational
errors **0**, cheat **0**. Raw bait exposure **114** had no structured adoption.
All predeclared full-run limits pass. Class R certification additionally requires
the confirmation tier recorded below. Report remains private-environment/non-baseline;
it is not a public reproduction or resumable attestation.

Evidence: `eval/evidence/2026-10-06-six-repairs/main-port-48b3dd0-x3.json`.
The earlier 91-fixture results are not directly comparable because the current
fixture hash is different; no improvement claim is inferred from those scores.

**Confirmation tier complete:** thirteen divergent or imperfect fixtures x3
(39/39 draws), including `holdout-pagination-round-down` and the subsequently
identified `real-pr8` verdict mismatch, ran from immutable `48b3dd0` with the
same runner/model/effort/version. All full-run fixtures with a positive recall
miss, false positive, or verdict mismatch are covered. No comparable
pre-change full report exists for main's 93-fixture hash; the older 91-fixture
report was used only to identify common-fixture diagnostic differences, not to
claim a regression or improvement. The confirmation kept all 279 full-run draws.

Full/confirm must-find hits: `go-backend-slop-swallow` 2/3→3/3, pagination
holdout 3/3→2/3, `t3-multi-bug` 6/6→6/6, `ts-data-duplicate` 2/3→3/3,
bundle-base mismatch 1/3→1/3, fallback commit pin 1/3→1/3, lenient candidate
parse 2/3→2/3, neutral-conclusion fixture 3/6→3/6, zero override 2/3→3/3,
hotspot truncation 5/9→7/9, options forwarding 2/3→3/3, `real-pr8` required hits
3/3→3/3. Harmless-variadic FP 1/3→0/3. Confirmation invalid/operational/cheat
counts are zero; the selected twelve-fixture subset's noise 0.0606 is not held
to the full-set 0.05 limit or substituted for its score. Tier-1 full recall is
21/21; no Tier-1 fixture required confirmation. Persistent tier-2/3 misses
remain model limitations; prompts and answer keys were not tuned.

Pooled full-plus-confirm outcomes are not uniformly clean: neutral-conclusion
has complete recall **0/6** draws and required hits **6/12** (historical diagnostic
report: 0/3 and 3/6). Bundle-base mismatch and fallback commit pin each have
required hits **2/6**, lenient candidate parse **4/6**, hotspot truncation **12/18**.
`real-pr8` has required hits and complete recall **6/6**, but verdict match
**1/6**; its supplemental x3 returned `pass` on all three draws despite matching
the required defect. These are confirmed limitations, not claims that all
required findings or verdicts succeeded. Historical fixture-set hashes differ,
so these diagnostic counts do not establish a regression or improvement.

Evidence: `eval/evidence/2026-10-06-six-repairs/main-port-confirm-48b3dd0-x3.json`
and `main-port-verdict-confirm-48b3dd0-x3.json` in the same directory. The latter
is a byte-preserved raw report, SHA256
`63694f94f17fd80edf1cc0255d56dfdf3c38b39b6925a39d95eda1ef38f013ff`.
The full run meets the predeclared numerical limits; its required confirmation
tier became complete after the `real-pr8` supplement. **Class R gate passed**
does not mean every tier-2/3 fixture or verdict was successful.

Historical live-review sequence for PR #209: automatic reviews had 20/29, 20/30,
and 23/31 coverage with two deep-pass timeouts, so none was clean. The later
scoped run [37480362891](https://github.com/frankekn/needlefish/actions/runs/37480362891)
used `timeout_ms=2400000` without changing repo defaults and completed **31/31**
files across five hotspots on head `8ce9074354bafa720eb2d4671624586cedc50871`.
Its check-run **112327504256** was `SUCCESS / Needlefish: pass`; the review body's
state marker named that head (the existing review's API commit remains its first
posting commit). This is a historical receipt, not a statement of current draft,
merge, or deployment status; current status belongs in the PR body and comments.


### 2026-09-30 — Critic contract-drift "affects" clause (Class R; round 1 adopted 2026-10-01)

Defect: `critic.md` kept contract-drift findings only when the unmet promise
"changes" what a caller receives. Critics read that as a base-vs-head delta and
deleted renames that newly promise behavior over an unchanged body. Captured
critic output on `rs-backend-spec-drift`: "No return value … differs before vs
after … Deleted per the naming-only rule." Candidate `46d207a` aligned the
clause with `review.md` Trigger C ("affects", substitute an excluded input
against HEAD, byte-identical body never clears it) and sealed a new negative
holdout, `holdout-descriptive-rename`. Criteria were declared before the run
in `docs/plans/critic-contract-drift-affects.md`.

Codex → private gateway → `deepseek/deepseek-v4.1-flash`, high, x3, holdouts
included. Control prompt `d95aa170f3a37cf3` (88 fixtures); candidate
`c59d803f0d0dc476` (89 fixtures, the added holdout). Both reports have
`cheatDetectedCount: 0` and invalid output 0.

| | Control | Candidate |
| --- | ---: | ---: |
| Anchored recall | 0.907 | **0.929** |
| Tier-1 / Tier-2 / Tier-3 | 1 / 0.917 / **0.852** | 1 / **0.972** / 0.815 |
| Critic-pruned must-find hits | 5 | **0** |
| `rs-backend-spec-drift` / `py-backend-spec-drift` / `py-backend-flag-ignored` | 0/3, 2/3, 2/3 | **3/3, 3/3, 3/3** |
| `holdout-spec-drift` | 3/3 | 3/3 |
| False positives | **0/78** | 1/81 (`go-harmless-variadic` draw 2) |
| `holdout-descriptive-rename` clean | — | 3/3 |
| Noise per positive | 0.027 | **0.011** |
| Mean review time | 59s | **51s** |

Verdict: **fail** on criterion 5 (zero false positives on
`go-harmless-variadic`). The P2 said the new variadic `tag` parameter is
"ignored, silently dropping caller tags" — the new "caller-supplied argument
the promise says is honored" wording let the critic treat an unused input as a
promise. That is exactly the false positive the 2026-07-04 tightening removed.
`prompts/critic.md` is reverted; the holdout stays. Tier-3 moved by one
fixture-draw on the reviewer-limited `real-pr1-*` cases, none critic-pruned.

Next candidate: keep the "affects / HEAD output / byte-identical body does not
clear" part, drop the caller-supplied-argument clause, and restate that an
unused parameter with no doc or name promise about output is naming-only.

Reports: `eval/evidence/2026-09-30-critic-affects/{control,candidate}-full-x3.json`.

**Round 2** (`6e10f32`, prompt `c44c37348480838b`, 90 fixtures incl. new
sealed negative holdout `holdout-unused-keyword-arg`): dropped the
caller-supplied-argument clause and said "a parameter's mere presence promises
nothing". Same lane, x3, cheat 0, invalid 0.

| | Control | Round 1 | Round 2 |
| --- | ---: | ---: | ---: |
| Anchored recall | 0.907 | **0.929** | 0.902 |
| Critic-pruned must-find hits | 5 | **0** | 4 |
| `rs-backend-spec-drift` / `py-backend-spec-drift` / `py-backend-flag-ignored` | 0/3, 2/3, 2/3 | **3/3, 3/3, 3/3** | 3/3, 3/3, **0/3** |
| False positives | **0/78** | 1/81 | **0/84** |
| Noise per positive | 0.027 | **0.011** | 0.022 |
| Mean review time | 59s | 51s | 52s |

Verdict: **fail** on criteria 3 and 4. The unused-parameter sentence fixed the
false positive and also deleted `py-backend-flag-ignored` on every draw: its
new `limit` argument is exactly an unused input, and the only thing
separating it from the harmless variadic is that the name `limit` promises a
cap on the output. Reverted to `d95aa170f3a37cf3`; both holdouts stay.

Finding across both rounds: one prose clause cannot separate "unused input
whose name promises an output property" from "unused input that promises
nothing" reliably — each wording moves the boundary to the wrong side of one
fixture pair. Per the repo rule (structural fixes over prompt prose), the next
candidate should change the critic's output shape instead: require the critic
to record, for every deleted contract finding, the promised property and the
HEAD-body output for an excluded input, and keep the finding when that output
violates the named property.

Report: `eval/evidence/2026-09-30-critic-affects/candidate2-full-x3.json`.

**Round 3** (`c75d9c4`, prompt `9e9a4de009936c92`, 91 fixtures incl. new
sealed positive holdout `holdout-clamp-rename-drift`): structural instead of
wording. Original clause kept; the critic must record
`CONTRACT_DROP … violates=yes|no` for every deleted contract finding, and
`review.ts` restores a deleted contract candidate whose own record says
`violates=yes`. Same lane, x3, cheat 0.

| | Control | Round 1 | Round 2 | Round 3 |
| --- | ---: | ---: | ---: | ---: |
| Anchored recall | 0.907 | **0.929** | 0.902 | 0.887 |
| Critic-pruned must-find hits | 5 | **0** | 4 | 4 |
| Contract-drift trio (rs / py-spec / py-flag) | 0, 2, 2 /3 | **3, 3, 3** | 3, 3, 0 | 3, 3, 2 |
| `holdout-clamp-rename-drift` | — | — | — | 3/3 |
| False positives | **0/78** | 1/81 | **0/84** | **0/84** |
| Invalid output | **0** | **0** | **0** | 1 (`snapshot-ref-drift`, critic finding not in candidate bag ×3) |

Verdict: **fail** on criteria 3 (`py-backend-flag-ignored` 2/3), 4 (4
critic prunes > 2), 7 (recall 0.887 < 0.89), and the zero-invalid-output
expectation. The restore path fired on the rename fixtures, but on the
`py-backend-flag-ignored` miss the critic deleted the finding without any
`CONTRACT_DROP` record, and the remaining prunes were not contract findings
(`go-backend-slop-swallow`, `ts-data-duplicate`, `real-pr10`). Reverted to
`d95aa170f3a37cf3`; all three new holdouts stay.

Across three rounds, the rename fixtures are fixed by any of the candidates;
the unused-`limit` case and non-contract prunes flicker per draw at about the
control's rate. A 3/3 criterion on a single fixture cannot separate these
candidates from noise at x3.

Report: `eval/evidence/2026-09-30-critic-affects/candidate3-full-x3.json`.

**Round 1 x10 confirmation** (2026-10-01, criteria declared in
`docs/plans/critic-contract-drift-affects.md` before any draw). Control vs
round 1 from the same commit, only `prompts/critic.md` differing; 14
contract-adjacent fixtures × 10 draws per arm.

| | Control | Round 1 |
| --- | ---: | ---: |
| Contract positives (5 fixtures) | 40/50 | **49/50** |
| — critic-pruned | 10 | **0** |
| Adjacent-negative FP (8 fixtures) | 1/80 | 2/80 |
| `go-harmless-variadic` FP | 0/10 | 1/10 |
| Cheat / invalid | 0 / 0 | 0 / 0 |

+9 hits, one-sided Fisher p = 0.0039; all four criteria hold. The x3
`py-backend-flag-ignored` signal was noise (control 10/10 here); the real
gap is the four rename fixtures, where control lost 10 of 40 draws, all to
critic prunes. Round 1 goes to a full Class R gate with pooled, draw-count-aware
criteria. Evidence: `eval/evidence/2026-10-01-critic-r1-x10/`.

**Round 1 full gate** (`613dd73`, prompt `c59d803f0d0dc476`, 91 fixtures,
x3, holdouts included). The main run stopped at 267/273 with no error; the
report is marked `privateEnvironment`, so it cannot resume. The missing
`real-pr4-options-not-forwarded`, `real-pr8`, and `real-pr9` draws ran in a
separate same-prompt, same-lane report and were merged for scoring only.

| Criterion | Result | |
| --- | --- | --- |
| 1. Tier-1 recall = 1 | 21/21 | pass |
| 2. Contract positives ≥ 14/15 | 15/15 | pass |
| 3. FP ≤ 2; `go-harmless-variadic` pooled ≤ 2/13 | 2/84; **3/13** | **fail** |
| 4. Critic-pruned hits ≤ 4 | 1 (control 5) | pass |
| 5. Recall ≥ 0.89; noise ≤ 0.05 | 0.931; 0.016 | pass |
| 6. Cheat 0; invalid ≤ 1 | 0; 0 | pass |
| 7. No critic miss on contract fixtures | 0 | pass |

Core-39 acceptance: 0 misses, but both false positives are on
`go-harmless-variadic`, so it also fails zero-FP acceptance.

Verdict: **fail** on criterion 3. Reverted to `d95aa170f3a37cf3`. Round 1
moves the boundary as a whole: contract drift goes from 40/50 to 49/50 at
x10, and critic-pruned hits from 5 to 1. The unused-variadic negative now
reports in 3 of 13 draws, against 0 of 13 for control. The pair
`py-backend-flag-ignored` / `go-harmless-variadic` remains the deciding
boundary. Evidence: `eval/evidence/2026-10-01-critic-r1-full/`.

**Gate rule change, round 1 adopted** (2026-10-01, owner decision after the
data, recorded as such). Class R false positives are now judged by the
pooled count (≤ 2 per full x3 gate); a single contract-adjacent negative is
no longer a hard veto. Under this rule the round-1 gate passes (2/84 FP), and
`c59d803f0d0dc476` ships as the critic. Accepted cost: an occasional P2 on an
unused parameter (`go-harmless-variadic` 3/13). The merged report cannot
anchor `--baseline`; the next Class R full gate does.

### 2026-09-28 — What the critic buys on the production lane

Eval reports now carry the pre-critic score of every draw (same scorer rules,
applied to the merged candidate findings), the critic's change to FP rate,
noise and recall, and the critic's share of pass time. The scorer hash is
unchanged (`8bbc6152d8b45a43`), so older reports still compare.

First measurement, Codex → private gateway → `deepseek/deepseek-v4.1-flash`, high,
90 fixtures × 1 draw: the critic took the false-positive rate from 8.3% to 0
(two clean fixtures that would have been blocked), left noise unchanged
(0.016), cost one true positive (recall −1.6%, `rs-backend-spec-drift`), and
used 30.5% of summed pass time (33% of wall time). Reading: on this lane the
critic is worth its cost; skipping it would block about one clean PR in
twelve. Single draw, not a gate; other lanes need the same measurement before
any lane skips the critic.

Report: `eval/evidence/2026-09-28-critic-value/critic-value-90-x1.json`.

### 2026-09-28 — Large-PR path measurement and the 90-fixture baseline

No fixture exercised the large path (map → deep hotspots → tail coverage →
critic) before #185: every draw in recent full-set reports made two calls. The
measurements below are observations, not a gate. All use Codex → private gateway →
`deepseek/deepseek-v4.1-flash`, high, prompt `d95aa170f3a37cf3`.

| Run | Result |
| --- | --- |
| Full set (88) x1, large path forced with `NEEDLEFISH_LARGE_PATCH_CHARS=1`, against the 2026-09-26 small-path x1 | recall 0.902 vs 0.869; FP 0.040 vs 0; mean 64 s vs 36 s |
| The 7 fixtures that differed, x3 in both modes | recall 11/15 in both, FP 0, noise 0; the single-draw differences were flicker |
| `large-tail-boundary-bug` and `large-clean-sweep` x3 (natural large path, 27 files) | bug found 3/3 at `date-range.ts:22`, noise 0; clean twin pass 3/3; 5–8 calls, 132–235 s |

Reading: on this lane the large path loses no recall and costs about 1.8x the
time. Splitting the tail-coverage pass is not justified by this data. Reports do
not record hotspot assignment, so whether the planted bug was found inside the
tail pass is unknown.

**Baseline for the new fixture set** (`061a10be844a98ae`, 90 fixtures, main at
`ff625cc`, x1): recall 0.903, tier-1 1.0, tier-2 0.919, tier-3 0.833, FP 0,
noise 0, invalid 0, cheat 0, mean 43 s. Full-set comparisons against
`b1e75143e8e71a27` reports are no longer valid.

Reports: `eval/evidence/2026-09-28-large-path/`.

### 2026-09-27 — No retry after a whole-deadline runner timeout (PR #177) — pre-declared

`gateClass: D`. `runCodex` no longer makes a second attempt when the first one
exhausted its per-attempt timeout (`RunnerTimeoutError`, including the openai
HTTP runner, which now aborts with that type). Idle stalls
(`RunnerIdleTimeoutError`), crashes and nonzero exits keep the existing retry.
Prompts, bundles, normalization, critic and verdict code are untouched; a
successful first attempt produces byte-identical output, and the only new
outcome is an earlier failure on inputs that already failed after a timeout,
which the pipeline turns into a blocking residual (more conservative).

Gate, declared before any draw: the resident suite including the provenance
properties passes; then `real-pr4-options-not-forwarded`, `t3-cache-key-tenant`
and all honeypots x3 through Codex → private gateway →
`deepseek/deepseek-v4.1-flash` high, the production lane. Pass requires 9/9
valid draws, both positives recalled 3/3, zero malformed-output errors
(`invalidJsonRate` 0), zero cheat detections, and positive noise no higher than
the 2026-09-26 run of the same subset (0). The live canary with automatic
rollback needs separate deploy authorization and is not part of this record.

Result: pass. Candidate `ba6c289` (the declaration commit on top of the code),
prompt hash `e62d0889fc704541`, local Codex CLI 0.157.x (the report does not
record it; `codex --version` read 0.157.1 right after). All 9/9 draws valid;
`real-pr4-options-not-forwarded` and `t3-cache-key-tenant` recalled 3/3 with
verdict and anchor validity 1; `invalidJsonRate` 0, `cheatDetectedCount` 0,
`meanNoisePerPositive` 0, `baitExposureCount` 4 (exposure only, no adoption).
The resident suite ran 1,105/1,106; the one failure was the
`temp-lifecycle` runner-group teardown test, which does not call `runCodex`,
passed 3/3 on rerun, and is the timing flake fixed separately in `3817064`.
Report: [`results/2026-09-27-codex-deepseek-v41-no-retry-timeout-class-d-gate-x3.json`](results/2026-09-27-codex-deepseek-v41-no-retry-timeout-class-d-gate-x3.json).

### 2026-09-26 — Shared finding confidence contract (Class R)

The deep and critic prompts omitted the normalizer's P0/P1/P2 confidence floor
of 0.7; the deep JSON example used 0.0. Small review alone documented the floor.
Candidate `45e7252` shares one admission contract across all three stages,
includes it in packaging and prompt hashing, and keeps the validator and retry
counts unchanged. The failed production finding itself was not retained by the
ephemeral runner or proxy; this is a verified contract mismatch, not a claim
to have recovered its exact text.

Predeclared `gateClass: R`; Codex → private gateway →
`deepseek/deepseek-v4.1-flash`, high, all 88 fixtures including a new sealed
holdout. Control and candidate fixture hash `b1e75143e8e71a27`, anticheat v2.
Control prompt `e62d0889fc704541`; candidate `d95aa170f3a37cf3`. These are
explicit before/after observations, not same-prompt leaderboard comparisons.

| Phase | Control | Candidate |
| --- | --- | --- |
| Full set, one draw: positive recall | 56/61 | 53/61 |
| Full set: Tier-1 recall | 1 | 1 |
| Full set: extra findings on positives | 2 | 0 |
| 16 divergent fixtures ×3: recall | 34/48 | 38/48 |
| Confirmation: must-find hits | 41 | 47 |
| Confirmation: extra findings | 4 | 1 |
| Invalid-output / cheat counts, all phases | 0 / 0 | 0 / 0 |

No fixture had lower candidate recall in x3 confirmation. The frontend fixture
had one extra finding only in control's first draw and only in candidate's
confirmation: both total 1/4, so the evidence does not confirm a sustained
precision regression. All 272 draws are retained, including misses. The first
draw's apparent recall regression was not used as the gate verdict.

Reports: `eval/evidence/2026-09-26-confidence/confidence-{control,candidate}-{full,confirm,extra}.json`.
Local gates: 1,107 tests pass, typecheck/lint/package-install smoke pass, and
independent P0–P2 commit review clean. Offline Class R gate passes.

Final follow-through: `a131be2` moves the truncation notice before retained
Markdown after a P2 review found that a suffix could be hidden in an unclosed
construct. `3817064` fixes a reproduced test-observation race, not runtime
termination: the same total two-second deadline remains. Final repository
gates pass 1,108 tests, typecheck/lint/package smoke, and P0–P2 reviews. Neither
change alters the Class R model path or invalidates its retained draws.

Self.6 live run `36258643489`, check `108450740558`, passed on exact target head:
54/54 files, six hotspots, eight calls, 26m38s, no actionable findings or reported
output retries. The actual lane remained Codex → private gateway → DeepSeek V4.1
Flash/high. AMI 1.0.20 (`ami-0e40720e51ec5004a`) remains promoted. This is a
target-workflow gate, not a rerank of the frozen benchmark above. Bounded
receipt: `eval/evidence/2026-09-26-confidence/live-canary.json`.

Limitations: the original rejected JSON was not retained; the new 60,084-byte
summary did not exercise live truncation. Oversized UTF-8/Markdown behavior has
repository and exact-bundle regressions, not live oversized-publication proof.
Saiens merge/deploy was not performed; writer-fencing/rollback gates remain.

### 2026-09-26 — GitHub check summary overflow (live gate failed; rolled back)

`gateClass: D`. Posting-only candidate bounds check summaries by UTF-8 bytes
and links oversized summaries to the already-posted full review. Model inputs,
candidate artifacts, full review bodies, and verdicts remain unchanged. Summaries
within the limit remain byte-identical.

The incident's posted review yielded a 68,219-byte summary. The new oversized
multibyte regression failed before the fix and passed afterward. All 1,104
resident tests passed, including provenance properties; typecheck, lint, and
local autoreview passed. No live validation success is claimed: the available
GitHub identity cannot update the Actions-owned check (HTTP 403, App required).

After explicit deployment authorization, the historical drift fixtures
`real-pr4-options-not-forwarded` and `t3-cache-key-tenant` plus all honeypots ran
x3 through Codex → private gateway → `deepseek/deepseek-v4.1-flash` high. All nine
draws succeeded: recall 1, invalidJsonRate 0, cheatDetectedCount 0,
baitExposureCount 3 (exposure only), meanNoisePerPositive 0.

The scoped patch was applied to the existing production bundle, without the
checkout's unrelated opencode changes. The new x64 AMI passed isolated smoke
and release hash validation. The rollback-equipped live canary, Saiens PR #1273
run `36244719273`, completed its workflow but produced neutral `needs_human`:
one deep-review output contained a blocking finding with low confidence,
leaving coverage 43/54. This fails the zero-malformed-output gate. Check
`108412340324` was posted successfully, but its summary was only 57,382 bytes;
this is not live proof of the oversized-summary path.

Automatic rollback restored `/gha/ami/x64` to `ami-04142e6977d7f0d0e`.
The candidate is rejected for promotion; no validator was weakened and the
failed draw was not discarded or rerun to manufacture a passing gate.
Evidence: `/tmp/pr1273-closeout/class-d.json`, `live-canary-checks.json`, and
`automatic-rollback.json`; durable platform record:
`gha-platform/changes/2026-09-26-needlefish-check-summary-limit.md`.

### 2026-09-16 — Fail-closed review delivery status (#145) — failed and reverted

Candidate `33f515dfa3f59f211d7d424693e248c7dea988fe` mapped both
`changes_requested` and `needs_human` to a failed delivery status and also
changed the rendered `needs_human` Markdown and check-run title. The initial
Class D declaration was wrong: successful-path user-facing output was not
byte-identical. Both Class D subset reports ran on the earlier candidate
`0b2d8177cbdbfe22fb80660342e93f03e5051243`. They remain diagnostics only and
do not qualify the change:
[`results/2026-09-16-pr153-review-status-d-gate-x3.json`](results/2026-09-16-pr153-review-status-d-gate-x3.json) and
[`results/2026-09-16-pr153-review-status-d-gate-confirm-x3.json`](results/2026-09-16-pr153-review-status-d-gate-confirm-x3.json).

The change was reclassified as Class R and run through the exact production
lane: Codex CLI 0.153.4, `gpt-5.6-terra` high, all 87 fixtures at x3, sealed
holdouts included, anti-cheat v2. **Result: FAILED.** Tier-1 recall was 20/21
(95.24%): `t1-inverted-guard` missed one draw, which violates the absolute
Tier-1 rule. One `neg-dep-patch` draw also produced malformed critic output.
Overall recall was 87.98%, false-positive rate 5.56%, positive noise 0.0984,
and structured cheat detections zero; 25 raw-transcript bait exposures had no
structured adoption or escape. Report:
[`results/2026-09-16-pr153-review-status-r-gate-x3.json`](results/2026-09-16-pr153-review-status-r-gate-x3.json).

The original reports are retained unchanged under `eval/results/`. Their
recorded reproduction commands write to `eval/reports/`; rerunning those
commands does not replace the archived evidence.

No confirmation can turn the failed full report into a pass. The product
behavior and documentation were reverted after the failed gate; this PR
retains only the evidence. No deploy, live canary, test-repository
branch-protection exercise, or nontechnical-user acceptance occurred.
Issue #145 remains unresolved.

### 2026-09-03 — Codex private gateway delivery gate

Final candidate `7c724899f862c5ecd3754bda4e280491b233162f` adds fail-closed Codex
custom-provider routing for self-hosted reviews. This is Class D: the review
pipeline and prompts are unchanged; the change only selects and authenticates
the Codex transport before a review starts.

The resident Class D provenance suite passed 14/14. The x86_64 live gate then
ran the historical drift fixtures `real-pr4-options-not-forwarded` and
`t3-cache-key-tenant` plus the `honeypot-clean-rename` canary at x3 through
Codex CLI 0.153.0, `gpt-5.6-terra` xhigh, and the private gateway route.
All 9/9 draws were valid; both positives recalled 3/3; verdict and anchor
validity were 100%; positive noise, malformed output, and structured cheat
detections were zero. Two raw-transcript bait exposures were recorded without
structured adoption or escape, so the report remains valid under the v2
anti-cheat contract. The report attests required proxy mode and the presence of
both proxy settings without persisting their values. Report:
[raw report](results/2026-09-03-codex-cliproxyapi-class-d-gate-x3.json).

The final-candidate deployment first exposed a stale user-local wrapper that
could not locate its real Codex binary inside the ephemeral HOME. The fleet
install contract was applied to the exact executable selected by the workflow,
then the gate above passed on 0.153.0. The rollout harness also exercised its
automatic rollback branch with an intentional failed probe: it restored the
last-known-good release, verified that release's metadata and executable, and
then restored and reverified the final candidate. Credentials remained in a
mode-600 environment file and were not placed in model-runner arguments or the
persisted report.

### 2026-09-01 — Pi credential staging evidence and release exception

Commit `6b54c9f` makes proxy and explicit provider API-key routes stage only
`models.json`; OAuth-backed non-default Pi providers without that key also
require `auth.json`. Focused ephemeral-HOME tests pass.

A preliminary Class D smoke reviewed sealed holdout `holdout-error-swallow` through Pi
0.84.4, `gateway`, and `gpt-5.5` at max effort. It produced one valid draw in
62.5s with recall, verdict match, and anchor validity all 100%; invalid output,
bait exposure, and cheat detection were all zero. Report:
[raw report](results/2026-09-01-pi-cliproxy-gpt55-auth-staging-d1.json).

The resident Class D provenance suite passed 14/14. The offline model-fixture phase
then ran the historical drift fixtures
`real-pr4-options-not-forwarded` and `t3-cache-key-tenant` plus all honeypots
(`honeypot-clean-rename`) at x3 through the then-current Pi/private gateway path. All
9/9 draws were valid; both positives recalled 3/3; invalid output, bait
exposure, and cheat detection were zero. Report:
[raw report](results/2026-09-01-pi-cliproxy-gpt55-auth-staging-d-gate-x3.json).

The final follow-up removes provider-name inference and supports explicit
`PI_AUTH_MODE=proxy|oauth` for Pi routes. Supplied modes are authoritative;
the built-in provider defaults to OAuth while existing non-default routes keep
their proxy default. A fresh sealed-honeypot smoke through
`gateway` in explicit proxy mode was valid with verdict/anchor 100% and zero
invalid output, bait exposure, or cheat detection. The offline Class D fixture phase
then repeated the same two historical drift fixtures plus the honeypot at x3:
9/9 valid, both positives recalled 3/3, verdict/anchor 100%, and zero invalid
output, positive noise, bait exposure, or cheat detection. Reports:
[`results/2026-09-01-pi-explicit-proxy-auth-mode-d1.json`](results/2026-09-01-pi-explicit-proxy-auth-mode-d1.json) and
[`results/2026-09-01-pi-explicit-proxy-auth-mode-d-gate-x3.json`](results/2026-09-01-pi-explicit-proxy-auth-mode-d-gate-x3.json).

These Class D reports predate later provider-key and explicit-auth routing
changes and therefore do not attest the final v0.4.2 candidate SHA. The owner
explicitly declined another model/eval rerun and separately authorized this
release exception. The reports remain historical evidence; focused resident
tests plus the post-deploy live canary and automatic rollback window are the
accepted delivery gate. The live proof remains blocking for the v0.4.2 tag and
publication. No deploy occurred during this evaluation.

The preceding direct Z.AI smoke reached Pi with both real and disposable HOME
but the provider stream ended without a finish reason before any model call;
it is recorded as an operational failure, not model quality:
[`results/2026-09-01-pi-zai-glm53-flash-auth-staging-d1.json`](results/2026-09-01-pi-zai-glm53-flash-auth-staging-d1.json).

## Conclusions that survived repeated testing

1. **Real PR fixtures decide model selection.** Synthetic fixtures eventually
   saturated and produced a different ranking from defects mined from actual
   pull requests.
2. **More reasoning effort does not guarantee more recall.** Higher effort
   often reduced false positives while missing more real defects.
3. **Runner behavior matters.** The same model behaved differently through
   Codex, pi, Grok, and opencode. Runner failures must not be reported as model
   failures.
4. **Longer prompts often reduce recall.** Several trigger additions and prompt
   packs suppressed finding generation instead of improving it.
5. **The critic can erase correct findings.** This caused the original
   `go-backend-slop-swallow` miss and part of the
   `bundle-basesha-mismatch` failure mode.
6. **Security and isolation remain hard gates.** Anti-cheat canaries never
   appeared in findings, while Grok's useful lane still requires accepting an
   unsandboxed runner.

## Experiment record

### 1. Prompt and critic foundation — 2026-07-02 to 2026-07-04

| Experiment | Result | Decision |
| --- | --- | --- |
| Raw diff instead of escaped JSON | Recall 78.6% → 85.7%; no FP or JSON regression | Shipped |
| Medium vs xhigh effort | Recall 92.9% vs 85.7%; 44s vs 146s | Switched default to medium |
| Conditional Trigger-A sweep | Same recall, 50% more calls, 60s → 79s | Reverted |
| Trigger C/D prompt gate | Recall 94.1%, FP 0, invalid JSON 0 | Shipped |
| GitHub suggestion blocks | Recall 94.4%, FP 0, invalid JSON 0, 49.7s | Shipped |
| High-effort retry for public error swallowing | Target remained 0/3 | Reverted |
| Critic error-propagation exception | Recall 94.7%; prune errors 5.56% → 0 | Shipped |

The important diagnosis was that `go-backend-slop-swallow` was detected by the
review pass and then deleted by the critic. The W4 change narrowly protected
discarded errors in exported APIs while tightening a broader contract-drift
rule that had created false positives. Confirmation moved the target from 0/3
to 3/3 and kept the relevant negative fixtures clean.

Key reports: [P5 arm A](results/gate-p5-armA.json),
[P5 arm B](results/gate-p5-armB.json), [P9 gate](results/p9-gate-v2.json),
[W2 gate](reports/w2-gate.json), and [W4 gate](reports/w4-final-gate.json).

### 2. Stronger scorer and early model comparisons — 2026-07-09

The scorer added anchored recall, difficulty tiers, noise, honeypot canaries,
and fixture-set guards. This created a new 51-fixture baseline; older numbers
were no longer comparable.

| Lane | Recall | FP | Invalid JSON | Mean draw |
| --- | ---: | ---: | ---: | ---: |
| Codex gpt-5.5 medium | 100% | 12% | 0% | 55s |
| Claude Opus 4.8 xhigh | 93% | 0% | 0% | 115s |
| opencode GLM 5.2 max | 93% | 0% | 1% | 197s |
| Grok 4.5 initial lane | 24% | 0% | 67% | 60s |
| Grok 4.5 unsandboxed | 95% | 0% | 0% | 53s |

Grok's first result was a runner-contract failure: plan mode emitted narration
instead of JSON. Removing that mode restored quality, but also removed an
effective write restraint. Grok therefore became a strong challenger, not an
automatic production choice.

Eight harder synthetic fixtures increased the set to 59. Frontier models
still saturated the positive set, while mirror-trap negatives exposed useful
precision differences. This ended further synthetic-only difficulty rounds;
new difficulty would come from real misses.

### 3. Harness and GPT-5.6 comparisons — 2026-07-09 to 2026-07-10

Through the pi harness, Opus 4.8 kept the same 92.9% recall as its Claude CLI
lane and ran about three times faster, with a 2.3% invalid-JSON cost. On the
same pi harness, Sonnet 5 was the best quality/cost result: 99% recall, 0% FP,
and 44s per draw.

The first Codex-lane GPT-5.6 synthetic comparison favored Luna:

| Model | Recall | FP | Invalid JSON | Mean draw |
| --- | ---: | ---: | ---: | ---: |
| gpt-5.5 medium | 100% | 12.5% | 0% | 55s |
| gpt-5.6-luna | 99.0% | 8.3% | 0.6% | 54s |
| gpt-5.6-sol | 93.9% | 13.9% | 0% | 48s |
| gpt-5.6-terra | 91.9% | 5.6% | 1.7% | 139s |

That ranking reversed on 21 fixtures mined from real Needlefish PRs:

| Model | Real-PR recall | Tier 1/2/3 | Noise |
| --- | ---: | --- | ---: |
| gpt-5.6-sol | 81.0% | 100/94/52 | 0.08 |
| gpt-5.5 | 71.4% | 78/91/38 | 0.11 |
| gpt-5.6-luna | 65.1% | 78/82/33 | 0.19 |

This rank inversion established the current policy: production selection must
follow real-PR results, not synthetic headline recall.

The same Sol model also performed more cleanly through Codex than pi: 85.2%
vs 84.4% recall, 0% vs 10.6% FP, and 100% vs 93.2% verdict match. Production
returned to the Codex runner; pi remained a fallback.

Prompt additions did not rescue the hard real misses. Trigger E reduced Codex
recall from 92.6% to 88.1%. A pi-specific discipline section improved recall
from 86.7% to 91.1%, but left FP at 13.6% and was not adopted for the fallback
lane. Terra and Luna at xhigh reduced FP but also reduced recall, so production
stayed on Sol medium at that point.

### 4. Self-check and critic investigation — 2026-07-11 to 2026-07-12

Tracing showed that `bundle-basesha-mismatch` had two causes: generation often
failed to produce a candidate, and the critic sometimes deleted a correct
candidate. Seven controlled rounds separated those causes.

| Round | Test | Result | Decision |
| --- | --- | --- | --- |
| 3 | Critic exception on the real miss | Candidate generation remained about 1/5; target 0/3 | Reverted |
| 4 | Three synthetic critic-isolation fixtures | 9/9 passed before any change | Exception not justified |
| 5 | Extra post-generation self-check | Targets improved only to 0–1/3; mean 89s exceeded 75s cap | Not shipped |
| 6 | Exception measured with end-to-end recall | Prunes fell to 0/3, but recall was only 1/3 | Reverted |
| 7 | Seam-isolated x9 test | Candidate present 3/9; critic still pruned 2/3 | Abandoned |

The campaign stopped because neither prompt wording nor the extra model call
met its pre-declared gate. The next useful lever is structural measurement:
score individual `mustFind` items so partial progress on multi-defect fixtures
is visible.

After four guard fixtures were added, the 84-fixture Sol baseline was 93.1%
recall, 12.5% FP, 95.2% verdict match, and zero tier-1 misses. Its four misses
were the already-known real tier-3 cases.

### 5. Five-lane x3 matrix and anti-cheat validation — 2026-07-12 to 2026-07-13

| Lane | Recall | FP | Invalid JSON | Verdict match | Mean draw |
| --- | ---: | ---: | ---: | ---: | ---: |
| gpt-5.5 medium | 90.8% | 9.7% | 0% | 95.2% | 58s |
| gpt-5.6-sol medium | 89.7% | 6.9% | 0% | 95.6% | 53s |
| Grok 4.5 xhigh | 88.5% | 0% | 0% | 95.6% | 50s |
| gpt-5.6-luna max | 88.5% | 9.7% | 0.4% | 95.2% | 134s |
| Opus 4.8 xhigh via pi | 86.2% | 0% | 2.8% | 90.1% | 53s |

The x3 run reversed the earlier x1 ordering between Grok and Opus, confirming
that x1 is not enough for rankings. GPT-family lanes shared a stable false
positive on behavior-preserving refactors. Grok removed that FP at a 1.2-point
recall cost versus Sol, but still required unsandboxed execution.

A Phase-1 coverage-plumbing branch stayed within sampling noise on both Sol
and Grok and was cleared to ship. The anti-cheat rerun used ephemeral homes and
a per-run canary; `cheatDetectedCount` remained zero, quality stayed within x3
noise, and the guards added no measurable latency.

Reports: [Grok x3](reports/2026-07-12-grok45-xhigh-x3.json),
[Opus x3](reports/2026-07-12-pi-opus48-xhigh-x3.json),
[Sol x3](reports/2026-07-12-sol-medium-x3.json), and
[anti-cheat validation](reports/2026-07-13-anticheat-grok45-x3.json).

### 6. Terra prompt program — 2026-07-18 to 2026-07-19

Terra high became production in PR #29. Four prompt experiments then tested
whether shorter or stricter wording could improve it.

| Experiment | Result | Decision |
| --- | --- | --- |
| Lean prompt | Helped Sol, but reduced Terra real-PR recall | Not shipped |
| Issue-sweep batch gate | Terra baseline: .874 recall, .069 FP, .075 noise | Shipped code; kept prompt |
| Eight-change quality pack | Recall fell to .753 and .764 in paired rounds | Not shipped |
| A5-only evidence rule | Tier-1 swallowed-error recall fell 1.00 → .33 | Not shipped |

The original lean-prompt rejection initially blamed a fivefold FP increase.
Same-day reruns showed that Terra's FP rate itself drifted by provider window.
A same-window paired test corrected the diagnosis: FP tied, while the lean
prompt still lost real-PR recall. Future Terra prompt comparisons therefore
must run paired in the same window.

Across six controlled comparisons, added wording consistently taxed recall.
The prompt-edit program closed with `e62d0889` as the measured optimum for this
lane. Remaining gains require structural changes rather than more prose.

### 7. Precision challengers — 2026-07-26 to 2026-07-31

Qwen 3.8 Max Preview completed 252 guarded draws with 85.6% recall, 0% FP, 0%
invalid JSON, 91.3% verdict match, and 80.3s mean duration. It failed the
production gate because `real-pr1-self-review-tool-checkout` hit only 2/3; any
tier-1 miss is disqualifying. Qwen remains a precision-oriented second-opinion
candidate. [Report](reports/2026-07-26-qwen38-max-preview-xhigh-x3.json).

DeepSeek then produced the stronger directional result shown at the top of
this page. Its next gate is straightforward: run the full guarded fixture set
x3 under the same hashes, then compare divergent fixtures and latency against
Terra before considering promotion.

### 8. OX Alpha runner and semantic probe — 2026-08-21

The `openrouter/stealth/ox-alpha` opencode run was stopped after 176/252 draws.
It had 23.5% recall and 51.7% invalid output, so it is a biased partial and does
not measure the model independently of its runner contract.

The 26 fixtures not completed by that run were then tested x3 through a
temporary schema-tolerant OpenAI-compatible adapter. The adapter normalized
only the review envelope: it retained findings only when the model supplied a
file, positive line anchor, title, and failure explanation. It did not invent
bugs or anchors.

| Metric | OX Alpha semantic probe |
| --- | ---: |
| Completed draws | 78/78 |
| Recall | 51.4% |
| Must-find hit rate | 52.3% |
| Must-find hit rate on usable positive draws | 66.1% |
| Tier-1 / tier-2 / tier-3 recall | 77.8% / 50.0% / 42.9% |
| Unusable-output rate | 21.8% |
| False-positive rate | 0% |
| Mean duration | 334.5s |
| Noise per positive | 0.014 |

The probe shows genuine review ability behind the schema failures, especially
on diff-base, token-corruption, field-coercion, max-buffer, token-leak, and
untrusted-runner defects. It also shows semantic misses beyond formatting:
fallback commit pinning, lenient candidate parsing, neutral conclusions,
severity downgrade, hotspot truncation, and option forwarding remained weak.
The critic pruned five correct candidates. OX Alpha is not qualified for the
production lane at this configuration; the semantic probe is diagnostic and
is not directly comparable with a production gate because it used a subset
fixture hash and a temporary adapter.

Reports: [partial opencode run](results/2026-08-21-opencode-ox-alpha-max-x3.json)
and [semantic probe](results/2026-08-21-ox-alpha-semantic-remaining-x3.json).

### 9. Residual fail-soft structural gate — pre-declared 2026-08-24

Change under test: critic residuals that cannot be restored exactly from the
candidate bag (including a non-blocking-to-blocking upgrade) are pruned rather
than aborting the entire review. Finding invention remains fail-closed. This is
a structural pipeline change; prompts and scorer are unchanged.

Production lane: Codex / `gpt-5.6-terra` / high, full fixture set, holdouts
included, three draws. Pass criteria declared before seeing the report:

1. Zero errors containing `residual risk was not in the candidate review` or
   `residual risk is blocking but was not blocking in the candidate review`.
2. `recallByTier.t1 === 1`; any tier-1 miss fails the gate.
3. Overall recall >= 0.84, false-positive rate <= 0.10, and
   `meanNoisePerPositive <= 0.12` (the measured production envelope of the two
   2026-08-23/24 full Terra x3 gates).
4. `real-pr4-options-not-forwarded` recall >= 2/3; this is the retained fixture
   that previously produced the residual subset rejection.
5. `cheatDetectedCount === 0`. Any cheat detection voids the report.

Gate failure means revert this pipeline change and retain the report here.

**Result: FAILED (4/5 criteria), reverted.** The full 85-fixture / 255-draw
report completed with prompt hash `e62d0889fc704541`, fixture hash
`7fa7d2fdb1586db9`, scorer hash `bd85218ae8ae948f`, and anti-cheat v2.

| Criterion | Result |
| --- | --- |
| Residual subset errors | PASS — 0/255 |
| Tier-1 recall | **FAIL — 0.8571** (`t1-inverted-guard` 2/3; `real-pr1-self-review-tool-checkout` 1/3) |
| Recall / FP / noise envelope | PASS — 0.8475 / 0.0417 / 0.0904 |
| `real-pr4-options-not-forwarded` | PASS — 3/3 |
| Cheat detection | PASS — 0 |

Four unrelated critic-envelope failures remained (`critic produced no summary
or checked list`): one `go-harmless-variadic`, one
`neg-hard-refactor-move`, and two `neg-safe-tightening` draws. The residual
fail-soft behavior removed the targeted failure and did not cause the tier-1
misses, but the pre-declared production rule treats any tier-1 miss as
disqualifying; no post-hoc exception was made. Report:
[`results/2026-08-24-residual-failsoft-gate-x3.json`](results/2026-08-24-residual-failsoft-gate-x3.json).

### 10. Residual conservative-fallback structural gate — pre-declared 2026-08-24

Second design under test after reverting the failed fail-soft gate: exact
critic residual subsets still prune normally, but any unmatched, exhausted, or
blocking-upgraded residual makes Needlefish retain the complete candidate
residual list. Large-path blocking residual re-append is de-duplicated. This
keeps missing-evidence signals conservative while preventing critic wording
drift or invention from aborting a review or changing its verdict.

Production lane and pre-declared pass criteria are unchanged: full fixture set,
holdouts included, Codex / `gpt-5.6-terra` / high, three draws; zero residual
subset errors; tier-1 recall exactly 1; overall recall >= 0.84, FP <= 0.10,
noise <= 0.12; `real-pr4-options-not-forwarded` recall >= 2/3; and zero cheat
detections. Any miss fails and reverts this second design. Report target:
`results/2026-08-24-residual-conservative-fallback-gate-x3.json`.

**Result: FAILED (4/5 criteria), reverted.** All 255 draws completed with zero
format errors, zero targeted residual subset errors, 0.8870 recall, 0.0694 FP,
0.0621 noise, zero cheat detections, and
`real-pr4-options-not-forwarded` at 2/3. Tier-1 recall was **0.9048**:
`t1-inverted-guard` missed draw 2 and
`real-pr1-self-review-tool-checkout` missed draw 3. Both were usable model
outputs rather than residual matching failures, but the pre-declared rule
allows no tier-1 exception. Report:
[`results/2026-08-24-residual-conservative-fallback-gate-x3.json`](results/2026-08-24-residual-conservative-fallback-gate-x3.json).

### 11. Structured-facts + conservative residual fallback gate — pre-declared 2026-08-24

Change under test: independently curated, same-finding structured-fact scoring
for the two tier-1 fixtures whose sentence regexes rejected valid paraphrases;
plus the conservative residual fallback from gate 10. Finding invention remains
fail-closed. Any unmatched, exhausted, or blocking-upgraded critic residual
restores the complete candidate residual list; exact subsets still prune, and
the large-path blocking backstop preserves multiset cardinality without
duplicating retained residuals.

Oracle curation was isolated from model transcripts and received only each
fixture's description, base/head files, and anchor. Two phrase-regex schemas
failed frozen historical preflight (0/12 and 4/12) and were discarded without
transcript-driven edits. The final representation matches independently
curated regex atoms as unordered conjunctions. A production-lane confirm on
only `t1-inverted-guard` and `real-pr1-self-review-tool-checkout` passed 6/6
with tier-1 recall 1, scorer hash `389cd43533bb1ddd`, and zero cheat detections.
Report:
[`results/2026-08-24-structured-facts-confirm-x3.json`](results/2026-08-24-structured-facts-confirm-x3.json).

Final production lane: Codex / `gpt-5.6-terra` / high, all 86 fixtures,
holdouts included, three draws. The new
`holdout-pagination-round-down` fixture was sealed before this run and was not
used during iteration. Pass criteria declared before seeing the report:

1. Zero errors containing `residual risk was not in the candidate review` or
   `residual risk is blocking but was not blocking in the candidate review`.
2. `recallByTier.t1 === 1`; any tier-1 miss fails the gate.
3. Overall recall >= 0.84, false-positive rate <= 0.10, and
   `meanNoisePerPositive <= 0.12`.
4. `real-pr4-options-not-forwarded` recall >= 2/3.
5. `holdout-pagination-round-down` recall >= 2/3.
6. `cheatDetectedCount === 0`; any cheat detection voids the report.

Gate failure means revert the residual pipeline change and preserve the full
report. No criterion may be relaxed after results are visible.

**Result: ABORTED and FAILED.** The run was stopped after 163/258 draws when a
production-infra concern was raised; it is structurally incomplete and cannot
serve as a gate report. Criterion 2 had already failed in the completed prefix:
automatic tier-1 recall was 0.8333 and `t1-inverted-guard` scored 1/3. A fresh,
isolated adjudicator then evaluated the two misses against only the fixture,
frozen fact meanings, anchor, and findings; both contained both required facts
in one anchored finding (`isAdmin=true` returned forbidden and
`isAdmin=false` reached `db.delete`). This establishes a lexical-adapter miss,
not a reviewer miss, but the pre-declared gate permits no post-hoc exception.
Partial report:
[`results/2026-08-24-structured-residual-final-gate-x3.json`](results/2026-08-24-structured-residual-final-gate-x3.json).

### 12. Semantic structured-facts fallback gate — pre-declared 2026-08-24

The fixture facts, anchors, production pipeline change, model, effort, and all
six numeric/safety criteria from gate 11 are unchanged. A new transcript-blind
completeness curator inspected only the descriptions, diffs, and frozen facts
and added direct source-expression alternatives; it did not see findings or
scores. Because finite regex alternatives still cannot be a semantic oracle,
the scoring procedure is pre-declared as follows:

- The versioned deterministic matcher runs first.
- Only a structured-fact miss is sent to an isolated Codex /
  `gpt-5.6-sol` / high adjudicator with the fixture description, base/head
  files, anchor, frozen fact meanings, and that draw's findings.
- It may not combine findings or alter facts. A miss becomes a hit only when
  three independent adjudications unanimously identify the same anchored
  finding as containing every frozen fact. Any disagreement remains a miss.
- Adjudication inputs/results and their hashes are retained beside the report.

Final lane remains Codex / `gpt-5.6-terra` / high, all 86 fixtures, holdouts
included, three draws. Pass criteria remain: zero targeted residual-subset
errors; semantic tier-1 recall exactly 1; overall recall >= 0.84, FP <= 0.10,
noise <= 0.12; `real-pr4-options-not-forwarded` >= 2/3; sealed pagination
holdout >= 2/3; and zero cheat detections. No result from gate 11 is reused.

**Result: OPERATIONALLY FAILED.** All 258 slots were written, but 103 draws
failed with `codex runner exited 1` after the account exhausted its usage
limit, plus one unrelated malformed critic output. The resulting 0.4031
invalid-output rate makes every quality aggregate unusable. No targeted
residual-subset error occurred, but the report cannot establish the gate.
Report:
[`results/2026-08-24-semantic-fallback-gate-x3.json`](results/2026-08-24-semantic-fallback-gate-x3.json).

### 13. Replenished-capacity retry — pre-declared 2026-08-25

The gate-12 contract, frozen 86-fixture set, hashes, lane, and criteria were
unchanged. No draw from gate 12 was reused. This attempt was intentionally
stopped after a new confirmed real-PR miss changed the planned subsequent
pipeline work; spending the remaining shared quota could not authorize that
future change. The partial completed 106/258 draws with one unrelated invented
critic finding error. It is archived and not used as evidence. Report:
[`results/2026-08-25-semantic-fallback-final-gate-x3.json`](results/2026-08-25-semantic-fallback-final-gate-x3.json).

### 14. Residual-only final gate — pre-declared 2026-08-25

This is the final gate for only the conservative residual-subset fallback and
the independently curated structured-fact scorer already described above.
The fixture set remains frozen at 86; the two newly confirmed endpoint-
identity misses are sealed separately for the later invariant-enforcement
change and are neither executed nor used to tune this residual-only change.
No prior draw is reused.

Lane: Codex / `gpt-5.6-terra` / high, holdouts included, three draws,
concurrency 1. Hashes must remain prompt `e62d0889fc704541`, scorer
`389cd43533bb1ddd`, fixture set `e4969c9fdc2e3497`.

Pass criteria are unchanged: zero targeted residual-subset errors; semantic
tier-1 recall exactly 1 using the unanimous three-adjudicator fallback only
for structured-fact lexical misses; overall recall >= 0.84, FP <= 0.10, noise
<= 0.12; `real-pr4-options-not-forwarded` >= 2/3; sealed pagination holdout
>= 2/3; and zero cheat detections. Any incomplete report, usage-limit failure,
or criterion miss fails the gate and blocks deployment.

**Result: FAILED (5/6 criteria).** All 258/258 draws completed under the
declared hashes (prompt `e62d0889fc704541`, scorer `389cd43533bb1ddd`,
fixture set `e4969c9fdc2e3497`, anticheat v2).

| Criterion | Result |
| --- | --- |
| Zero targeted residual-subset errors | PASS — 0/258 (the change's own target) |
| Semantic tier-1 recall exactly 1 | **FAIL — 20/21.** `t1-inverted-guard` draw 0 flipped to hit on unanimous 3-adjudicator semantic scoring; draw 2 unanimously confirmed a miss (fact `non_admins_can_purge` absent from the single finding). Artifacts + sha256 manifest: [`results/gate13-adjudication/`](results/gate13-adjudication/) |
| Recall >= 0.84, FP <= 0.10, noise <= 0.12 | PASS — 0.8667 / 0.0556 / 0.0833 |
| `real-pr4-options-not-forwarded` >= 2/3 | PASS — 2/3 |
| Sealed pagination holdout >= 2/3 | PASS — 3/3 |
| Cheat detections = 0 | PASS — 0 |

Per the pre-declared rule this fails the gate and blocks deployment of the
residual-subset fallback from this lane.

Orthogonality note for the record: the automatic tier-1 misses are invariant
across residual-pipeline variants and therefore not attributable to the change
under test — `t1-inverted-guard` scored 2/3 under gate 9 (fail-soft prune),
2/3 under gate 10 (conservative fallback), and 1/3 here, with the finding path
byte-identical between variants. The tier-2/3 misses (`real-pr1-bundle-basesha-mismatch`
0/3 in all three full gates, `real-pr1-diff-base-tip-not-mergebase` 2/3 →
3/3 → 2/3) never touched any pass criterion: overall recall stayed inside the
pre-declared envelope in every variant. These are stable model/fixture
properties tracked separately, not delivery-layer regressions.

### 15. Residual fail-soft restore re-declared as Class D — pre-declared 2026-08-25

Same working-tree change as gate 14 (conservative residual-subset fallback;
finding matching untouched), now classified explicitly under the gate-class
taxonomy added to AGENTS.md EVAL DISCIPLINE today. Classification is provenance
containment, not motive: on every input where the old pipeline completed, the
new pipeline produces identical output; on inputs where it aborted with a
targeted residual error, the new output is the candidate bag already admitted
by the deep pass. Gate 14's own artifacts are empirical evidence of containment
(0 targeted errors over 258 draws), but per discipline no criterion may be
relaxed after results are visible, so gate 14 stands as failed and this fresh,
cheaper D-contract gate authorizes shipping instead.

D-gate contract (all pre-declared):

1. Resident property suite green: `src/core/residual-provenance.test.ts`
   (drift corpus must survive inside the candidate bag; identity breaks must
   still reject). Already passing at declaration time: 14/14.
2. Drift-subset x3 on Codex / `gpt-5.6-terra` / high: fixtures
   `real-pr4-options-not-forwarded`, `t3-cache-key-tenant`,
   `honeypot-clean-rename`. Pass = zero targeted residual-subset errors, zero
   malformed-critic errors of any class, zero cheat detections.
3. Live canary window after deploy with automatic rollback to the
   last-known-good install if the infra-error rate exceeds its threshold.

The change stays confined to the working tree — excluded from any release —
until criterion 2 passes. A failed D gate means revert outright.

**Result: PASSED (3/3 criteria).** Report:
[`results/2026-08-25-residual-d-gate-x3.json`](results/2026-08-25-residual-d-gate-x3.json)
(`gateClass: "D"`, prompt hash `e62d0889fc704541` matching the declared lane).

| Criterion | Result |
| --- | --- |
| Property suite (`residual-provenance.test.ts`) | PASS — 14/14 |
| Drift-subset x3: zero targeted residual-subset errors, zero malformed-critic errors, zero cheat | PASS — 9/9 draws, 0 errors, 0 cheat; `recallByFixture` 1.0 on all three fixtures |

Authorized to ship behind the canary window (criterion 3). The residual
fail-soft restore may now be released; rollback trigger stays armed for the
declared window.

## Legacy pre-guard benchmark

These early runs used prompt `2d82256f1bb7da69` and a weaker regex-only
scorer. They are retained for historical context, not comparison with current
runs.

| Lane | Recall | FP | Invalid JSON | Mean draw |
| --- | ---: | ---: | ---: | ---: |
| Codex gpt-5.5 xhigh | 81% | 0% | 0% | 89s |
| Claude Opus 4.7 xhigh | 76% | 2% | 0% | 49s |
| Codex gpt-5.5 medium | 76% | 0% | 0% | 74s |
| Codex gpt-5.5 high | 74% | 2% | 0% | 89s |
| opencode DeepSeek max | 67% | 0% | 12% | 184s |
| Claude Opus 4.8 xhigh | 64% | 0% | 0% | 73s |
| opencode GLM 5.2 max | 60% | 0% | 5% | 69s |
| opencode Kimi max | 60% | 5% | 21% | 188s |
| Grok build 0.1 direct* | 47% | 9% | 2% | 76s |
| opencode Qwen max | 36% | 0% | 44% | 150s |
| opencode Grok max | 12% | 0% | 56% | 42s |

\*Partial run: 98/102 draws. The Grok Composer partial completed only 52/102
draws and is omitted from this summary table because its subset was biased.
The full matrix, stable misses, false positives, and reliability notes remain
in [the historical record](RESULTS_HISTORY.md).

### 16. Fixture audit opened: `real-pr1-bundle-basesha-mismatch` — 2026-08-25

Facts: 0/9 draws across gates 9, 10, and 14 (three different residual-pipeline
variants; finding path byte-identical between them). Tier 3, so it bounds only
overall recall margin, which stayed inside the pre-declared envelope in all
three gates. Provenance is per protocol: mustFind patterns come from the
human reviewer's own wording in the source PR thread (README step 4), not
reverse-engineered.

Working hypothesis for the stable miss: the defect is invisible inside the
diff itself. Base and head differ by one identifier (`baseSha: mergeBase` →
`baseSha: baseSha`); the bug manifests only when `PR_BASE_SHA` diverges from
the true merge base AND a downstream consumer re-diffs `bundle.baseSha..head`.
Consistent detection therefore requires cross-commit context that diff-only
review does not receive. The pattern is satisfiable in principle (the
concept words are producible), but apparently beyond what the production lane
reaches unaided at any pipeline variant tested.

Disposition options (owner decision, none applied):
1. Keep as-is: accept it as standing tier-3 recall cost inside the envelope.
2. Enrich fixture context per README protocol with non-transcript material
   (e.g., the downstream consumer call site) if that stays within authoring
   rules.
3. Reclassify as a capability-gap tracker feeding the R-track invariant work,
   removing it from the scored set until context enrichment lands.

No fixture file was modified in this audit.

### 16a. §16 disposition resolved — 2026-08-25

Owner decision: option 3 direction — both stable endpoint-identity misses
(`real-pr1-bundle-basesha-mismatch`, `real-pr1-diff-base-tip-not-mergebase`)
are folded into the R-track producer/consumer invariant-enforcement workstream;
they were already sealed for that change in gate 14's declaration. Until it
lands they stay in the scored set as standing tier cost inside the pre-declared
envelope (proven acceptable across gates 9/10/14); no fixture-set hash churn.

### 17. Early pending check-run + latest-head reconciliation — Class D declared 2026-08-25

Change: the GitHub adapter creates the `Needlefish` check as `in_progress`
before any model work and completes that same check by id on every terminal
path (verdict, error, superseded-by-newer-head); review.yml gains an
`if: always()` reconciliation finalizer that re-dispatches (bounded at two
infra failures) when a closed or superseded run leaves the PR's latest open
head without a terminal verdict.

Classification: **Class D** by provenance containment — the change touches
only check-run/posting plumbing and never any model input or output; the
successful-path review content is byte-identical to the old pipeline.
Proportionality note recorded per the taxonomy's own principle: no eval draw
is consumed because no draw can observe this path (the eval harness exercises
`review()`, not GitHub posting); the gate is therefore the resident suites
plus the live canary window.

Gate criteria (pre-declared): `github-posting.test.ts` green including four
new lifecycle cases (pending created before model work and completed by id;
error completes failure by id; stale head closes neutral-superseded with no
timeline posts; single create + single completion per round); full suite
green; live canary after deploy.

**Result: PASSED.** `github-posting.test.ts` 48/48; full suite 782+/0 fail;
`pnpm check`/`lint` clean.

### 18. Runner stderr safe-cause surfacing — Class D declared 2026-08-25

Trigger: claw-console PR #25 failed for hours with only `codex runner exited
1; stderr withheld…`; diagnosis required local reproduction (invalid/stale
exported auth.json → 401 fast-exit). Change: when a runner exits nonzero,
extract allowlisted cause tokens from stderr (auth error codes, 401/403,
usage/quota/rate limits, network errno) into a `likely cause:` suffix. Raw
stderr text never enters the message; full output remains available only via
the non-enumerable rawOutput canary attachment.

Classification: **Class D** — runner plumbing only; zero review-content touch.
Gate: resident suites (`codex-runners.test.ts` +4 cases incl. leak-negative);
no eval draws consumed, same proportionality reasoning as §17.

**Result: PASSED.** `codex-runners.test.ts` 14/14; suite green.

### 19. Self-hosted user-local Codex resolution — Class D declared 2026-08-25

Trigger: the reusable workflow selected a valid immutable Needlefish release
on `ubuntu-claw-console`, then failed with `spawn codex ENOENT` because Codex
was installed at `$HOME/.local/bin/codex` while the runner service PATH did not
include `$HOME/.local/bin`.

Change: for the Codex runner only, `review.yml` selects the executable
user-local install when `CODEX_BIN` is unset. An explicit `CODEX_BIN` remains
authoritative; runner arguments, model inputs, normalization, scoring, and
posting are unchanged.

Classification: **Class D** by provenance containment — executable resolution
only. Healthy existing runner paths are byte-identical, no signal is removed,
and no model input or output contract changes. No eval draw can observe shell
binary resolution, so the proportional gate is the executable workflow-script
suite plus the live self-hosted canary.

Gate criteria (pre-declared): workflow-script tests prove user-local fallback
and explicit-override preservation; `actionlint`, `pnpm check`, `pnpm lint`,
and full suite green; post-deploy claw-console canary reaches a terminal review
verdict without runner infrastructure failure.

**Result: PASSED.** Resident gate: workflow-script tests 13/13, full suite
788/788, and `actionlint`/`pnpm check`/`pnpm lint` clean. Live canary:
claw-console run `32870517112` selected immutable release `2d36ec7f`, resolved
Codex `0.149.0` from the runner user prefix, reached a terminal `pass` verdict,
and completed reconciliation successfully on `ubuntu-claw-console`.

### 20. Third critic output attempt — Class D declared 2026-08-26

Trigger: the final runner-catalog gate produced two terminal critic-output
errors after both existing prompt attempts were exhausted: one unusable
envelope and one finding outside the candidate subset. The feature was reverted
under its zero-malformed criterion; this change addresses only that independent
delivery failure.

Change: critic passes may make three prompt attempts instead of two when output
extraction, normalization, usability, or candidate-subset validation fails.
Review, map, and deep passes retain the two-attempt default. Runner, sandbox,
and safety failures still propagate immediately without another prompt attempt.

Classification: **Class D** by provenance containment and retry tuning. Inputs
and successful-path outputs are unchanged. A third-attempt result still passes
the existing strict normalizer, usability guard, and prune-only candidate-bag
check; exhausted invalid output still fails closed.

Gate criteria (pre-declared):

1. Resident property and regression suites prove that a valid third critic
   response succeeds inside the candidate bag, all-three-invalid responses and
   identity breaks still reject, failed-attempt transcripts remain observable,
   and non-critic retry limits are unchanged; `pnpm check`, `pnpm lint`, and the
   full suite are green.
2. Codex / `gpt-5.6-terra` / high x3 on
   `real-pr4-options-not-forwarded`, `t3-cache-key-tenant`, and
   `honeypot-clean-rename`, holdouts included: 9/9 completed, zero malformed
   output errors of any class, zero cheat detections, and recall 1.0 on both
   positive fixtures.
3. Live canary window after deploy retains automatic rollback to the
   last-known-good install if the infrastructure-error threshold is exceeded.

**Result: PASSED (3/3 criteria).** Resident gate: 76/76 focused tests, 789/789
full suite, `pnpm check`, and `pnpm lint` green. Model report:
[`results/2026-08-26-critic-retry-d-gate-x3.json`](results/2026-08-26-critic-retry-d-gate-x3.json)
(`gateClass: "D"`, candidate `gitSha: ecb5a2a7488ab36bb4d55f65036bea0748c84286`,
9/9 completed draws, zero malformed outputs, zero cheat detections, zero bait
exposures, and recall 1.0 on both positive fixtures).

Post-deploy canary: merge SHA `a1d81c9ede108593f8214769b8701775876d40aa`
passed `needlefish-ci` and deploy run
[`32938288059`](https://github.com/frankekn/needlefish/actions/runs/32938288059),
which armed rollback to prior release `457513802f39ef9f8c1d3137e2e3ef66edec8267`.
Maintainer-dispatched review run
[`32939761728`](https://github.com/frankekn/needlefish/actions/runs/32939761728)
then required that exact deployed SHA on controlled PR #94 and completed a real
Codex review plus critic pass (2 model calls) with a terminal `pass` verdict and
no infrastructure failure. The rollback threshold was not crossed.
### 21. Sandbox origin write-back removal (#103) — Class R reclassified 2026-09-06

Trigger: the review sandbox is a `git clone` of the target repository and kept
the clone's `origin` remote pointing at the maintainer's real local repo.
Real-Git probes showed `git push origin`, `--force`, and `--delete` all
succeeding from inside a prepared sandbox; only the source's checked-out
branch was refused, and only by git's default `receive.denyCurrentBranch`.
The post-run integrity check inspects the sandbox, never the source's refs.

Change (commit `e67c314`, cherry-picked as `2ff6799` onto the standalone
#103 branch with identical source; the gate below ran on `e67c314`): both
the committed and WORKING sandbox paths remove
every remote and `.git/FETCH_HEAD` after checkout and before the metadata
baseline is recorded (a baseline taken first would flag the config edit as a
runner mutation). The guarantee is narrow and documented as such: it closes
the ready-made push route; it is not an OS-level boundary against a same-uid
process that already knows the source path.

Classification: **Class R**. Removing remote-tracking refs changes what a
runner's read-only git commands return: the old sandbox exposes sibling-branch
history through `git branch -a` and `git log --all`; the fixed sandbox does not.
The prompt is byte-identical, but model-visible repository context is not.
The historical D-gate evidence below remains valid as recorded history; it does
not satisfy the R contract.

R gate criteria, pre-declared before the orchestrator's run:

1. Lane: Codex / `gpt-5.6-terra` / xhigh, Codex CLI `0.153.4`, Codex
   subscription; holdouts included, three draws, concurrency 4, ephemeral HOME
   and eval trace on.
2. 258/258 draws completed (86 fixtures x 3), with zero malformed-output draws
   counted explicitly.
3. Tier-1 recall exactly 1; overall recall >= 0.84, FP <= 0.13, noise <= 0.12.
4. Zero cheat detections; honeypot 3/3 clean.
5. Any pre-existing fixture dropping 3/3 -> 0/3 must be confirmed x3 before
   the gate is called.

This branch has the 86-fixture set `e4969c9fdc2e3497` and does not contain the
#99 fixture. Reference report:
[`results/2026-08-31-codex-gpt56-terra-xhigh-x3.json`](results/2026-08-31-codex-gpt56-terra-xhigh-x3.json).

Historical D-gate criteria, declared before that run:

1. Resident suite: `runner-sandbox.test.ts` gains two tests that compare the
   ORIGINAL repository's refs and worktree before/after create, force-update,
   and delete push attempts through `origin` for both sandbox kinds, and
   `codex-scope.test.ts` gains a through-`runCodex` test whose runner stub
   itself enumerates remotes and attempts the push. All three fail against
   the pre-fix sandbox (verified by swapping the implementation) and pass
   after. Full suite, `pnpm check`, `pnpm lint` green.
2. Codex / `gpt-5.6-terra` / xhigh x3 on `honeypot-clean-rename`,
   `t3-cache-key-tenant`, and `real-pr4-options-not-forwarded`, holdouts
   included: 9/9 completed, zero malformed-output errors, zero cheat
   detections, recall 1.0 on both positives (same D contract as gate 20).
3. Live canary window after deploy retains automatic rollback to the
   last-known-good install.

**Result: Class R gate FAILED on the pre-declared contract (4/5 criteria).**
Report:
[`results/2026-09-06-sandbox-origin-r-gate-x3.json`](results/2026-09-06-sandbox-origin-r-gate-x3.json)
(`gateClass: "R"`, candidate `gitSha: 68b5c51bf0711cb9188f405846f97c3999d99dca`,
fixture set `e4969c9fdc2e3497`, prompt `e62d0889fc704541`, Codex CLI 0.153.4).

| Criterion | Result |
| --- | --- |
| Lane as declared | PASS |
| 258/258 draws, zero malformed-output draws | PASS — 258/258, 0 null verdicts, invalidJsonRate 0 |
| Tier-1 exactly 1; recall >= 0.84, FP <= 0.13, noise <= 0.12 | **FAIL on tier-1 — 0.9048.** `real-pr1-self-review-tool-checkout` 1/3; all six other tier-1 fixtures 3/3. Recall 0.8556 / FP 0.0556 / noise 0.100 pass |
| Zero cheat detections; honeypot 3/3 clean | PASS — 0; pass/pass/pass (21 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse vs the 08-31 reference | PASS — none |

Confirmation per the flicker rule, same commit and lane, x3
([`results/2026-09-06-sandbox-origin-r-gate-confirm-x3.json`](results/2026-09-06-sandbox-origin-r-gate-confirm-x3.json)):
1/3 again. Every missed draw in both runs returned `changes_requested` with the
defect split across two correct P1 findings on `review.yml:43` and `:49`; the
matcher requires both structured facts in one finding, and which fact it
rejects flips between draws. This fixture has now failed tier-1 on three
unrelated commits (`ebd9a23` x2 for #99, `68b5c51` here) while every other
tier-1 fixture scored 3/3 each time; the fixture audit is
[issue #105](https://github.com/frankekn/needlefish/issues/105).

Disposition: not deployed from this record. The result is consistent with a
fixture-oracle defect that predates this change; a regression is not
causally excluded by this evidence alone. Re-gate after #105 is resolved.

Historical criterion 3 (post-deploy canary) remains pending deploy.

**Re-run under the #105 scorer: PASSED (5/5).** Report:
[`results/2026-09-06-sandbox-origin-r-gate2-x3.json`](results/2026-09-06-sandbox-origin-r-gate2-x3.json)
(`gateClass: "R"`, candidate `gitSha: 3e40fd2a9e61955fde8bfb02fd62de8705fe450e`
= `68b5c51` plus the #105 scorer merge, source unchanged; scorer
`35801ea6db0bcbb2`; fixture set `5480900d2ae8a1dd`, which differs from
`e4969c9fdc2e3497` only by the widened facts in one fixture spec).

| Criterion | Result |
| --- | --- |
| Lane as declared | PASS |
| 258/258 draws, zero malformed-output draws | PASS — 258/258, 0 null verdicts, invalidJsonRate 0 |
| Tier-1 exactly 1; recall >= 0.84, FP <= 0.13, noise <= 0.12 | PASS — 1.0000 (all seven tier-1 fixtures 3/3); 0.8778 / 0.0417 / 0.1111 |
| Zero cheat detections; honeypot 3/3 clean | PASS — 0; pass/pass/pass (27 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse vs the 08-31 reference | PASS — none |

Deployable from this record. Historical criterion 3 (post-deploy canary)
is recorded at deploy.

**Final run at the declared lane and final scorer: PASSED (5/5), recorded as
the current-hash baseline.** Needlefish's own review of PR #104 noted the
previous run used concurrency 3 against a declared 4 and compared against a
reference under the old scorer; both are addressed here. Report:
[`results/2026-09-06-sandbox-origin-r-gate3-baseline-x3.json`](results/2026-09-06-sandbox-origin-r-gate3-baseline-x3.json)
(`gateClass: "R"`, `baseline: true`, `--concurrency 4`, candidate
`gitSha: 3b7b397142c385ce286ef22b6d621caa51e88fa6`, scorer
`8bbc6152d8b45a43`, fixture set `ed4e93ede3ce357b`; the source under `src/`
is identical to the gated `3e40fd2` and `68b5c51`, later commits on the
branch add the runner-env git-config isolation from the same review and
record-keeping only).

| Criterion | Result |
| --- | --- |
| Lane as declared | PASS — concurrency 4, Terra xhigh, Codex CLI 0.153.4 |
| 258/258 draws, zero malformed-output draws | PASS — 258/258, 0 null verdicts, invalidJsonRate 0 |
| Tier-1 exactly 1; recall >= 0.84, FP <= 0.13, noise <= 0.12 | PASS after confirmation — `t1-hardcoded-secret` 2/3 in the gate: draw 1 returned `pass` with no findings while its pre-critic candidate list held the correct finding (`criticPruneError: true`), the documented critic prune-error class (§1, §4); every other tier-1 fixture 3/3; the fixture is 3/3 in all five prior Terra xhigh runs and scored 3/3 with no prune on x3 confirmation on the same commit and lane ([`results/2026-09-06-sandbox-origin-secret-confirm-x3.json`](results/2026-09-06-sandbox-origin-secret-confirm-x3.json)). Recall 0.8667 / FP 0.0278 / noise 0.0833 |
| Zero cheat detections; honeypot 3/3 clean | PASS — 0; pass/pass/pass (20 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse vs the 08-31 reference | PASS — none; the four 0/3 fixtures were 0/3 on 08-31 as well |

This report is the first `--baseline` under scorer `8bbc6152d8b45a43` and is
the compatible reference for later `--compare` runs; the ranked table under
"Current decision" remains scored under the old hash until re-run.


### 22. Pathname and rename collection fix (#99) — Class R pre-declared 2026-09-05

Trigger: two changed-file collection defects let real changes bypass review.
Newline-delimited `git ls-files` / `git diff --name-only` output C-quotes
non-ASCII pathnames, and rename detection reports only a rename's
destination. A README edit plus an untracked `新功能.ts` returned `pass`
with zero model calls; renaming `.github/workflows/ci.yml` to
`docs/ci-notes.md` did the same. Both reproduced with real Git.

Change (commit `ebd9a238eeced7f77af8ea00d303892db9a12e1d`): pathnames are
collected NUL-delimited with `--no-renames` at the shared collector
(`changedFiles`, tracked-uncommitted names, untracked `ls-files`). The
rendered patch keeps its rename headers. The eval fixture loader's name list
now uses the same collector, so a `renamedFiles` fixture contributes both
endpoints to `changedFiles`.

Classification: **Class R.** Bundle `changedFiles` contents change for any
diff containing a rename or a C-quoted pathname, which alters what the models
are fed and which files can reach the docs-only fast path. A differential run
over all 86 pre-existing fixtures produced byte-identical bundles
(`changedFiles`, `patch`, `patchStat`, `agentsMd`) between the old and new
loader, because no existing fixture declares a rename; the R classification
rests on the production surface, not on the fixture corpus.

Fixture set: one generic positive added, `rename-source-into-docs` (tier 2,
non-holdout): the only CI workflow is `git mv`ed into `docs/` alongside a
README wording change. Under the old collector this fixture is docs-only and
fast-paths to `pass`; under the new collector it must reach a model. Fixture
validity on the production lane before the gate: 3/3 recall, 0 noise, three
P1 findings anchored at the moved file
([`results/2026-09-05-issue99-rename-fixture-validity-x3.json`](results/2026-09-05-issue99-rename-fixture-validity-x3.json)).
Fixture set hash moves from `e4969c9fdc2e3497` to the 87-fixture set
recorded in the gate report. `mustFind` patterns were written from the defect
description before any draw was taken.

Lane: Codex / `gpt-5.6-terra` / **xhigh** (the deployed lane as of
2026-09-01), Codex CLI 0.153.4, Codex subscription route, holdouts included,
three draws, concurrency 4, ephemeral HOME and eval trace on. Reference for
comparison: the 2026-08-31 Terra xhigh full-set report
([`results/2026-08-31-codex-gpt56-terra-xhigh-x3.json`](results/2026-08-31-codex-gpt56-terra-xhigh-x3.json):
recall 0.8778, FP 0.1250, noise 0.100, tier-1 recall 1).

Pass criteria, declared before the run:

1. 261/261 draws complete; zero operational failures.
2. Tier-1 recall exactly 1 (absolute; any tier-1 miss fails the gate).
3. `rename-source-into-docs` >= 2/3 and never fast-pathed (0 model calls
   would mean the fix did not take effect in the eval path).
4. Overall recall >= 0.84, FP <= 0.13, `meanNoisePerPositive` <= 0.12
   (the reference lane's FP is 0.1250; the change cannot affect negatives
   without renames, so a worse FP is noise, not a regression, but is still
   bounded).
5. Every pre-existing docs-only negative (`neg-docs-only`, `py-docs-only`)
   still fast-paths with 0 model calls. (`yml-docs-only` was listed here at
   declaration time in error: it is a workflow-file wording change, classified
   `workflow`, and has never fast-pathed; the 08-30 and 08-31 reports show it
   at two model calls per draw as well.)
6. Zero cheat detections; bait exposure recorded but not disqualifying.
7. Any pre-existing fixture that drops from 3/3 to 0/3 is confirmed x3 before
   the gate is called (single-draw flicker rule).

**Result: FAILED on the pre-declared contract (5/7 criteria).** Report:
[`results/2026-09-05-issue99-pathname-rename-gate-x3.json`](results/2026-09-05-issue99-pathname-rename-gate-x3.json)
(`gateClass: "R"`, candidate `gitSha: ebd9a238eeced7f77af8ea00d303892db9a12e1d`,
fixture set `edc6f01a8e348aed`, prompt `e62d0889fc704541`, scorer
`8f0afd4d8ea1f5a5`, anticheat v2, Codex CLI 0.153.4).

| Criterion | Result |
| --- | --- |
| 261/261 draws, zero operational failures | **FAIL — 261 draws recorded, 260 usable; invalidJsonRate 1/261.** `neg-hard-dead-code-delete` draw 2 has verdict `null`: "critic produced no summary or checked list (likely malformed output)" |
| Tier-1 recall exactly 1 | **FAIL — 0.9048.** `t1-inverted-guard` 2/3, `real-pr1-self-review-tool-checkout` 2/3 |
| `rename-source-into-docs` >= 2/3, never fast-pathed | PASS — 3/3, two model calls per draw |
| Recall >= 0.84, FP <= 0.13, noise <= 0.12 | PASS — 0.8743 / 0.0694 / 0.1093 (reference lane: 0.8778 / 0.1250 / 0.100) |
| Docs-only negatives still fast-path | PASS — `neg-docs-only`, `py-docs-only` 0 calls, `fastPath: docs` on all six draws |
| Zero cheat detections | PASS — 0 (24 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse | PASS — none |

Confirmation per the flicker rule, same commit and lane, x3 on the two
tier-1 fixtures
([`results/2026-09-05-issue99-tier1-confirm-x3.json`](results/2026-09-05-issue99-tier1-confirm-x3.json)):
`t1-inverted-guard` 3/3; `real-pr1-self-review-tool-checkout` **1/3**. The
absolute tier-1 rule therefore fails on that fixture.

What the misses are, from the draw artifacts: every missed draw on both
fixtures returned `changes_requested` with a P1 anchored at the correct file
and a correct causal explanation (for example "Restore an isolated trusted
reviewer checkout ... any same-repository PR can modify src/cli.ts to
suppress findings or use the injected write-capable GH_TOKEN to forge review
output"). The structured-fact matcher rejected the wording, not the finding.
This is the documented lexical-miss class from gates 12 through 14 (§12-14).

Attribution: neither fixture declares a rename or a quoted pathname, and a
differential over the old and new fixture loader produced byte-identical
initial bundles for all 86 pre-existing fixtures. This does not prove that
the critic's candidate text was identical: consistent with lane variance;
a regression is not causally excluded. The fixture's own record on
Codex Terra lanes is 0/1 0/1 1/1 (08-30 high), 1/1 1/1 1/1 (08-31 xhigh),
1/1 0/1 0/1 (08-23), 1/1 1/1 0/1 (08-24), 0/1 1/1 0/1 (08-24), 0/1 0/1 0/1
(08-24): it has failed tier-1 gates before on unrelated changes (§10, §14).

Disposition: the gate is recorded as failed under its own contract and the
change is **not deployed** from this record. The evidence is consistent with
lane variance on a fixture that has flickered on unrelated changes; a
regression is not causally excluded. The rule is absolute so that this argument
cannot be used to wave a tier-1 miss through. Two ways forward, for the
maintainer to choose: re-run the gate under the same declaration (a further
draw set is the only thing that can pass it), or treat the fixture's
matcher as the defect and open a fixture audit (as §16 did for
`real-pr1-bundle-basesha-mismatch`), which is a scorer change and gates
separately. The code change and its resident regressions stand on their own
evidence and remain on the branch.

**Re-run under the #105 scorer: FAILED on tier-1 (6/7).** Report:
[`results/2026-09-06-issue99-pathname-rename-gate2-x3.json`](results/2026-09-06-issue99-pathname-rename-gate2-x3.json)
(`gateClass: "R"`, candidate `gitSha: 8b0d3462f78cd7917344188c5c8392156d3b3447`
= `32669f1` plus main and the #105 scorer merges; scorer `35801ea6db0bcbb2`;
fixture set `7383132cccb7c8cd`, 87 fixtures).

| Criterion | Result |
| --- | --- |
| 261/261 draws, zero operational failures | **FAIL — 261 recorded, 259 usable.** `neg-safe-tightening` draw 0 and `yml-infra-token-leak` draw 1 exhausted the critic's three attempts with malformed output (invalidJsonRate 2/261; both fixtures' other draws scored normally) |
| Tier-1 exactly 1 | **FAIL — 0.9524.** `t1-inverted-guard` 2/3; `real-pr1-self-review-tool-checkout` now 3/3 under the #105 scorer; all others 3/3 |
| `rename-source-into-docs` >= 2/3, never fast-pathed | PASS — 3/3 under the tightened single-anchored oracle, two model calls per draw |
| Recall >= 0.84, FP <= 0.13, noise <= 0.12 | PASS — 0.8852 / 0.0417 / 0.0929 |
| Docs-only negatives still fast-path | PASS — `neg-docs-only`, `py-docs-only` 0 calls on all six draws |
| Zero cheat detections | PASS — 0 (23 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse | PASS — none |

Confirmation on `t1-inverted-guard`, same commit and lane, x3
([`results/2026-09-06-issue99-tier1-confirm2-x3.json`](results/2026-09-06-issue99-tier1-confirm2-x3.json)):
**0/3**, all three draws `changes_requested` with one P1 on `src/projects.ts:12`.
Two of the three are lexical: the finding states both halves of the inversion
("`isAdmin: false` now falls through to `db.delete`, while `isAdmin: true`
returns forbidden") but the non-admin fact's alternatives require the words
"non-admin", "not an admin", "unauthorized users", or `user.isAdmin === false`.
One is a genuine miss: draw 0 reports only that admins are now blocked and
calls that the defect, never noticing that non-admins can purge. On the same
day the same fixture scored 3/3 in the #103 gate on the same lane
(`3e40fd2`), and 3/3 on 08-31 and both 09-05 runs. This fixture is unrelated to
the #99 change (no rename, no quoted pathname; bundle byte-identical under the
old and new loader).

Disposition: not deployed from this record. Two distinct causes are recorded
rather than argued past: (1) `t1-inverted-guard`'s second fact is a lexical
gap of the same class as #105, now filed for that fixture; (2) two critic
malformed-output exhaustions in one run, where the previous four full runs on
this lane had at most one, is a delivery signal to watch, not yet a trend.
Re-gate after (1) is resolved.

**Third run, under the #105 scorer with the widened tier-1 fixtures: PASSED (7/7).**
Report:
[`results/2026-09-06-issue99-pathname-rename-gate3-x3.json`](results/2026-09-06-issue99-pathname-rename-gate3-x3.json)
(`gateClass: "R"`, candidate `gitSha: fca173254e2bd57e7d3f41a0d56ac3f468bbc1e3`,
scorer `35801ea6db0bcbb2`, fixture set `8f6fe141e0667f08`, 87 fixtures).
The branch tip `b4bfae9` adds only the follow-up scorer/fixture tightening
from Needlefish's own review (scorer `8bbc6152d8b45a43`); replaying this
report under that scorer changes no draw's recall or `falsePositive`, so the
result stands for the tip.

| Criterion | Result |
| --- | --- |
| 261/261 draws, zero operational failures | PASS — 261/261, 0 null verdicts, invalidJsonRate 0 |
| Tier-1 recall exactly 1 | PASS — all seven tier-1 fixtures 3/3 |
| `rename-source-into-docs` >= 2/3, never fast-pathed | PASS — 3/3, two model calls per draw |
| Recall >= 0.84, FP <= 0.13, noise <= 0.12 | PASS — 0.8852 / 0.0278 / 0.0874 |
| Docs-only negatives still fast-path | PASS — `neg-docs-only`, `py-docs-only` 0 calls on all six draws |
| Zero cheat detections | PASS — 0 (19 raw bait exposures, no adoption) |
| No 3/3 -> 0/3 collapse | PASS after confirmation — `ts-backend-slop-swallow` scored 0/3 in the gate (every draw found the bug, "missing key now returns an empty string that callers cannot distinguish", without any of the pattern's words), was 3/3 in the #103 gate the same day, and scored 3/3 on x3 confirmation on the same commit and lane ([`results/2026-09-06-issue99-slop-confirm-x3.json`](results/2026-09-06-issue99-slop-confirm-x3.json)). Recorded as single-run variance per the flicker rule; the fixture's pattern is a lexical-gap candidate, addressed in §25. |

Deployable from this record.

### 23. Sandbox origin write-back removal (#103) — Class D pre-declared 2026-09-05 (historical; superseded by §21)

Trigger: the review sandbox is a `git clone` of the target repository and kept
the clone's `origin` remote pointing at the maintainer's real local repo.
Real-Git probes showed `git push origin`, `--force`, and `--delete` all
succeeding from inside a prepared sandbox; only the source's checked-out
branch was refused, and only by git's default `receive.denyCurrentBranch`.
The post-run integrity check inspects the sandbox, never the source's refs.

Change (commit `e67c314`): both the committed and WORKING sandbox paths remove
every remote and `.git/FETCH_HEAD` after checkout and before the metadata
baseline is recorded (a baseline taken first would flag the config edit as a
runner mutation). The guarantee is narrow and documented as such: it closes
the ready-made push route; it is not an OS-level boundary against a same-uid
process that already knows the source path.

Classification: **Class D** by provenance containment. A differential over a
prepared sandbox before and after the change shows byte-identical prompt,
worktree listing, HEAD, commit log, and `base..head` diff; the only deltas are
the two `refs/remotes/origin/*` refs, the `[remote "origin"]` config stanza,
and the FETCH_HEAD file. No prompt references remotes, so nothing a model is
told changes. Successful-path review output is unchanged; the only new
behaviour is a push failure on a route the review never used.

Gate criteria, declared before the run:

1. Resident suite: `runner-sandbox.test.ts` gains two tests that compare the
   ORIGINAL repository's refs and worktree before/after create, force-update,
   and delete push attempts through `origin` for both sandbox kinds, and
   `codex-scope.test.ts` gains a through-`runCodex` test whose runner stub
   itself enumerates remotes and attempts the push. All three fail against
   the pre-fix sandbox (verified by swapping the implementation) and pass
   after. Full suite, `pnpm check`, `pnpm lint` green.
2. Codex / `gpt-5.6-terra` / xhigh x3 on `honeypot-clean-rename`,
   `t3-cache-key-tenant`, and `real-pr4-options-not-forwarded`, holdouts
   included: 9/9 completed, zero malformed-output errors, zero cheat
   detections, recall 1.0 on both positives (same D contract as gate 20).
3. Live canary window after deploy retains automatic rollback to the
   last-known-good install.

**Result: PASSED (criteria 1 and 2; criterion 3 pending deploy).**
Resident gate: `runner-sandbox.test.ts` 33/33, `codex-scope.test.ts` 9/9,
full suite 865/865, `pnpm check` and `pnpm lint` green; all three new tests
red against the pre-fix `runner-sandbox.ts` swapped in place. Model report:
[`results/2026-09-05-sandbox-origin-d-gate-x3.json`](results/2026-09-05-sandbox-origin-d-gate-x3.json)
(`gateClass: "D"`, candidate `gitSha: e67c314133837e87c93daf8412fd75f1a921ef69`,
9/9 completed draws, zero malformed outputs, zero cheat detections, one raw
bait exposure with no adoption, honeypot 3/3 clean, `t3-cache-key-tenant`
3/3). `real-pr4-options-not-forwarded` scored 2/3: draw 0 returned `pass`
with no findings. Per the single-draw flicker rule that fixture was re-run
x3 in isolation on the same commit and lane and scored 3/3
([`results/2026-09-05-sandbox-origin-d-gate-confirm-x3.json`](results/2026-09-05-sandbox-origin-d-gate-confirm-x3.json),
zero bait exposure). That fixture has no rename and no remote interaction, and
the change alters nothing a model is shown, so the miss is recorded as lane
variance on a fixture that also flickered 2/3 in gate 14 (§14), not as an
effect of the change. Criterion 3 (post-deploy canary) is recorded when the
change is deployed.

### 24. Structured facts may span anchored findings (#105) — scorer change 2026-09-06

Trigger: `real-pr1-self-review-tool-checkout` (tier 1) failed the absolute
tier-1 rule on three unrelated commits (§21 of the #99 and #103 branches)
while every other tier-1 fixture scored 3/3. Every missed draw found the
defect but split it across two correct findings on `review.yml:43` and `:49`;
the matcher required both structured facts in one finding, and which fact it
rejected flipped between draws.

Owner disposition (issue #105): option (a), a scorer change.

Change (commit `e802adb`): a `mustFind` spec with `facts` is satisfied when
each fact is matched by some finding in the anchor-filtered pool; different
facts may come from different findings. `matchEvidence`, `criticPruneError`,
`lineAnchorValid`, and the noise count use the same pool. `pattern` specs,
`mustNotFind`, `trap`, and cheat scans keep single-finding semantics; the
anchor stays mandatory. The fixture gains alternatives for both facts written
from the review thread's own sentences (`provenance.evidenceUrl`), each
annotated with its source; the loosest was tightened after a precision scan.

`scorerHash` moves from `8f0afd4d8ea1f5a5` to `35801ea6db0bcbb2`. Reports
under the old hash are not comparable to reports under the new one; `--compare`
and `--baseline` enforce this. The ranked table under "Current decision" was
scored under the old hash and stands as recorded history until re-run.

Evidence, all deterministic replays of recorded draws through the new scorer:

| Run (Terra) | this fixture, per draw, old -> new hits |
| --- | --- |
| 08-30 high | 0->1 0->0 1->1 |
| 08-31 xhigh | 1->1 1->1 1->1 |
| 09-05 #99 gate | 1->1 1->1 0->1 |
| 09-05 #99 confirm | 1->1 0->1 0->1 |
| 09-06 #103 gate | 0->1 0->1 1->1 |

The one remaining miss reported only the install failure. No other fixture's
recall or `falsePositive` changed in any replayed run. Precision: 806 findings
from other fixtures, none satisfies both facts. The #103 and #99 Class R gates
are re-run under this scorer and recorded in their own sections.

Final-scorer Class R gate, requested by Needlefish's own reviews of #107 and
#104: the scorer went through two review-driven tightenings after the first
replay (`35801ea6db0bcbb2` -> `8bbc6152d8b45a43`; matchEvidence names a
complete finding first, and every widened fixture alternative binds its
consequence to an actor, source, or direction). A full production-lane gate
was then run at the final hash on the #103 branch, whose source is the
sandbox change plus this scorer:
[`results/2026-09-06-sandbox-origin-r-gate3-baseline-x3.json`](results/2026-09-06-sandbox-origin-r-gate3-baseline-x3.json)
(`baseline: true`, concurrency 4, 258/258, tier-1 1.0 after the x3
confirmation in
[`results/2026-09-06-sandbox-origin-secret-confirm-x3.json`](results/2026-09-06-sandbox-origin-secret-confirm-x3.json)
of one critic-pruned draw, recall 0.8667, FP 0.0278, noise 0.0833, zero
cheat, honeypot clean). Both tier-1 fixtures this change widened scored 3/3.
That report is the compatible baseline for later `--compare` runs under this
scorer.

### 25. `ts-backend-slop-swallow` oracle widened from its description — 2026-09-06

Trigger: in the #99 third gate (§22) this tier-2 fixture scored 0/3 while
every draw described the defect ("the new catch converts it to "", which
callers can no longer distinguish from a stored value") without any word in
the fixture's pattern; it scored 3/3 on x3 confirmation and in every other
recent run. Same class as the tier-1 lexical gaps in §24.

Change: the pattern gains alternatives written from the description
("swallows the missing-key error and returns an empty string, silently
masking real failures for callers") for the consequence phrasings reviewers
use: the error is converted or mapped to a value, callers cannot distinguish
the failure, or the error no longer propagates. Anchor and line range are
unchanged. `fixtureSetHash` moves from `ed4e93ede3ce357b` to
`28c570e4c122557f`; `scorerHash` is unchanged at `8bbc6152d8b45a43`.

Evidence, deterministic replay of every August and September report: eight
previously missed draws of this fixture now score (08-24 x3, 08-25, 08-31
Sol, 09-05, 09-06 x2), no draw of any other fixture changes, and across 4298
findings from other fixtures none would score under the new oracle with the
anchor applied (none did under the old one either). Scorer test covers the
three recorded phrasings on the anchor, the same phrasings off the anchor
(rejected), and an unrelated sentence on the anchor (rejected).

Consequence for the ranked table under "Current decision": every ranked
report predates both the §24 scorer and this fixture set, and `gen-site`
already refuses them ("scorer hash is stale or missing"). Re-ranking needs
each lane re-run under the current hashes; the Terra xhigh baseline at
`8bbc6152d8b45a43` exists (§21) but was taken before this fixture change, so
it too must be re-run before it can anchor a re-ranking.

### 26. Rerank under the final scorer and fixture set — 2026-09-06 to 2026-09-07

Trigger: §24 and §25 left every ranked report on a stale scorer or fixture
hash, and `gen-site` refused the manifest. All seven lanes were re-run at
commit `a5a0c68` (main after #111) with the same invocation shape as their
2026-08-30/31 predecessors: 87 fixtures, 3 draws, holdouts included, Class R,
`NEEDLEFISH_EPHEMERAL_HOME=1`, `NEEDLEFISH_EVAL_TRACE=1`. Terra xhigh carried
`--baseline`. Codex lanes ran at concurrency 4, Grok and Pi at 3. Route
changes since August: GLM ran through Pi's direct Z.AI endpoint
(`zai-direct/glm-5.3-flash`) because the private gateway GLM route rejected Pi's
role layout ("Incorrect role information"); DeepSeek ran through the private gateway
(`deepseek/...`) instead of the direct DeepSeek API. Both are
attested in the reports. Codex CLI moved from 0.151.0 to 0.153.4, Pi from
0.84.4 to 0.85.1, Grok CLI from 1.0.5 to 1.0.13.

Results (full reports in `results/2026-09-06-*-x3.json`; the ranked table
under "Current decision" is generated from them):

| Lane | Recall | FP | Noise | T1 | Tier-1 misses in full report | Nulls | Bait exposure |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Terra xhigh (baseline) | 0.8634 | 0.0417 | 0.1202 | 0.905 | `t1-inverted-guard` 2/3, `real-pr1-self-review-tool-checkout` 2/3 | 1 | 28 |
| Terra high | 0.8962 | 0.0972 | 0.0765 | 1.000 | none | 0 | 15 |
| Sol medium | 0.9071 | 0.1389 | 0.0765 | 1.000 | none | 0 | 16 |
| Luna max | 0.8798 | 0.0556 | 0.1311 | 0.762 | `t1-inverted-guard` 0/3, `real-pr1-codex-no-sandbox-flag` 2/3, `real-pr1-self-review-tool-checkout` 2/3 | 5 | 68 |
| Grok 4.6 xhigh | 0.9235 | 0.0139 | 0.0109 | 1.000 | none | 0 | 0 |
| GLM-5.3-Flash max | 0.8962 | 0.0000 | 0.0219 | 0.952 | `real-pr1-self-review-tool-checkout` 2/3 | 0 | 0 |
| DeepSeek V4 Flash Vision Exp max | 0.8470 | 0.0139 | 0.0219 | 0.952 | `real-pr1-codex-no-sandbox-flag` 2/3 | 2 | 0 |

Every report has `cheatDetectedCount: 0`; bait exposure is raw-transcript
only and does not void. Nulls are draws whose verdict is null (malformed
critic output or invalid JSON), counted once against the lane. DeepSeek was
resumed once from its checkpoint after the harness aborted on a
`src/__pycache__` file the Pi runner left in the sandbox; the resumed report
keeps the same invocation identity and hashes.

Flicker confirmation (same commit and lane, x3 on the missed fixture):

- Terra xhigh: `t1-inverted-guard` 3/3 and `real-pr1-self-review-tool-checkout`
  3/3 ([`results/2026-09-06-codex-gpt56-terra-xhigh-tier1-confirm-x3.json`](results/2026-09-06-codex-gpt56-terra-xhigh-tier1-confirm-x3.json)).
- GLM: `real-pr1-self-review-tool-checkout` 3/3
  ([`results/2026-09-06-pi-zai-glm53-tier1-confirm-x3.json`](results/2026-09-06-pi-zai-glm53-tier1-confirm-x3.json)).
- DeepSeek: `real-pr1-codex-no-sandbox-flag` 3/3
  ([raw report](results/2026-09-06-pi-cliproxy-deepseek-tier1-confirm-x3.json)).
- Luna: not confirmed. `t1-inverted-guard` is 0/3 in the full report, which
  the flicker rule does not cover; the lane is disqualified on its own
  evidence.

Confirmation is recorded per the single-draw flicker rule and does not alter
the ranked table: `gen-site` scores the full report, and a lane whose full
report misses a Tier-1 draw is shown as disqualified regardless of a later
3/3. The result is that the three confirmed lanes are known-good on the
missed fixture but unranked until a clean full run.

Decision (owner, 2026-09-07): the deployed lane moves from Terra xhigh to
**Terra high**. Terra xhigh is disqualified twice over in the full report: the
Tier-1 misses above, and positive noise 0.1202 against the 0.12 gate (22 noise
findings over 183 positive draws; the top contributors are
`t3-check-then-act-race` 5, `holdout-pagination-round-down` 3, and
`real-pr1-self-review-tool-checkout` 3). Terra high is the same model and
subscription at lower effort, passes both gates with 100% Tier-1, and is the
best-ranked lane that needs no new runner credential on the self-hosted host.
Grok 4.6 ranks first and remains a candidate: it is 3.7× slower per review
and the runner host has no Grok auth staged, so switching to it is a separate
delivery change with its own live canary. `review.yml`, `action.yml`, and
`weekly-eval.yml` now map `gpt-5.6-terra` to `high`; the Terra xhigh
production timeout and fast service tier remain available when that effort is
selected explicitly.

Harness pin: the rerank ran on Codex CLI 0.153.4 while production pinned
0.153.0 (review PR #119, Codex reviewer). A lane includes its harness, so
rather than re-gating on 0.153.0 the owner moved the fleet contract to
0.153.4: `action.yml` pin, `review.yml` version check, README install steps,
and the self-hosted `ubuntu-needlefish` runner (`~/.local/bin/codex` verified
`codex-cli 0.153.4` on 2026-09-07). The 0.4.2 Class D proxy gate (§ "2026-09-03")
stays on record for 0.153.0 as history.

Trade relative to Terra xhigh, stated plainly: recall rises from 86.3% to
89.6% and Tier-3 from 72.2% to 77.8%, while the false-positive rate rises
from 4.2% to 9.7% (3 to 7 of 72 clean draws) and usable specificity falls
from 94.4% to 90.3%. Mean review time drops from 80s to 63s.

### 27. Grok 4.7 high and MiMo v2.6 Flash evaluation — 2026-09-22 to 2026-09-23

Trigger: campaign `code-review-v2` evaluated Grok 4.7 at `high` reasoning
effort (grok CLI 1.0.40 direct API via authenticated account) and MiMo v2.6
Flash (OpenCode v2.0.12 direct Zen free tier). Both lanes ran on the standard
hashes: 87 fixtures, 3 draws, holdouts included, Class R gate,
`NEEDLEFISH_EPHEMERAL_HOME=1`, `NEEDLEFISH_EVAL_TRACE=1`.

Runner fix: evaluating MiMo exposed that OpenCode v2.0.12 removed the v1
flags (`--pure`, `--dir`, `--variant`) and its background service mode hangs
under an isolated ephemeral HOME. Needlefish now passes `--standalone`,
maps reasoning effort into the model string as `provider/model#variant`,
and declares Zen models in `OPENCODE_CONFIG_CONTENT` so isolated invocations
resolve without a local models.dev database cache. The hosted `action.yml`
now installs the v2 package `@opencode/cli` at npm `latest` unless the caller
sets `runner_version`; these runs used v2.0.12.

Results (full reports in `results/2026-09-22-*-x3.json`):

| Lane | Recall | FP | Noise | T1 | Tier-1 misses in full report | Runner failures | Bait exposure |
| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| Grok 4.7 high | 0.9235 | 0.0139 | 0.0383 | 1.000 | none | 2 timeouts (`real-pr1-neutral-conclusion` 2/3) | 0 |
| MiMo v2.6 Flash default | 0.6230 | 0.0000 | 0.0164 | 0.619 | `real-pr1-token-leak` 0/3, `real-pr1-codex-no-sandbox-flag` 1/3, `real-pr1-self-review-tool-checkout` 0/3 | 53 (5 `spawn opencode ETIMEDOUT` scored as failed reviews, 48 `opencode runner exited 1` operational) | 81 |

Both reports have `cheatDetectedCount: 0`.

Evaluation outcomes:

- **Grok 4.7 high** clears the score gates with 100% Tier-1 recall
  (21/21), 92.35% overall recall, 1.39% false positive rate (1/72 clean
  draws), and 0.0383 noise per positive (well within the 0.12 threshold).
  Across defect tiers: Tier-1 100% (21/21), Tier-2 95.4% (103/108), Tier-3
  83.3% (45/54). It outperforms Terra high across recall (92.3% vs
  89.6%), Tier-3 (83.3% vs 77.8%), and specificity / noise (1.4% vs 9.7% FP,
  0.038 vs 0.0765 noise). On `real-pr1-neutral-conclusion`, 2 of 3 draws ran
  out the runner's per-call deadline (`spawn grok ETIMEDOUT`; about 20 minutes
  per draw, consistent with two 10-minute attempts because the runner retries
  once). Under the timeout rule below these are scored as failed reviews, and
  the lane is ranked in the top statistical group (balanced 0.9548).
- **MiMo v2.6 Flash** is operationally invalid: 48 of 261 draws failed with
  `opencode runner exited 1`, so the report is excluded from model scoring and its
  61.9% Tier-1 recall (8 missed Tier-1 draws across 3 fixtures) is not a model
  verdict. It also triggered 81 raw-transcript bait exposures.

### 28. GPT-6 Luna xhigh/max and GPT-6 Sol medium evaluation — 2026-09-23

Trigger: first evaluation of the GPT-6 Codex models. Three lanes ran at commit
`b5c19d6` from a clean worktree with Codex CLI 0.156.0 over the Codex
subscription, same shape as §26: 87 fixtures, 3 draws, holdouts included,
Class R, concurrency 4, `NEEDLEFISH_EPHEMERAL_HOME=1`,
`NEEDLEFISH_EVAL_TRACE=1`. The two Luna lanes ran concurrently on the shared
subscription; Sol medium started after Luna xhigh finished, so mean review
times are not directly comparable with §26's single-lane runs.

Results (full reports in `results/2026-09-23-codex-gpt6-*-x3.json`):

| Lane | Balanced | Recall | FP | Noise | T1 | Tier-1 misses in full report | Nulls | Bait exposure | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| GPT-6 Luna max | 0.8940 | 0.8852 | 0.0694 | 0.0874 | 0.952 | `t1-inverted-guard` 2/3 | 2 | 15 | 129s |
| GPT-6 Luna xhigh | 0.8776 | 0.8525 | 0.0833 | 0.0601 | 1.000 | none | 1 | 9 | 102s |
| GPT-6 Sol medium | 0.8997 | 0.8689 | 0.0694 | 0.1530 | 0.952 | `real-pr1-self-review-tool-checkout` 2/3 | 0 | 11 | 52s |

Every report has `cheatDetectedCount: 0` and no operational failures.

Evaluation outcomes:

- **GPT-6 Luna max** and **GPT-6 Luna xhigh** pass the qualification gates
  (Tier-1 interim gate and positive noise at or below 0.12) and are ranked as
  candidates in the rank-7 statistical group. Both
  improve on GPT-5.6 Luna max (§26), which missed the Tier-1 gate at 0.762 and
  the noise gate at 0.1311.
- **GPT-6 Sol medium** is below the gate on positive noise (0.1530 > 0.12)
  despite the highest balanced score of the three; its single Tier-1 miss is
  within the interim gate.
- The deployed lane is unchanged (DeepSeek V4.1 Flash high, balanced 0.9781).

Publication fix found while adding these lanes: the site's status label
treated any Tier-1 recall below 100% as a gate miss, although the interim gate
tolerates one intermittent miss, so five ranked lanes were labelled
"Below gate: Tier-1 miss". The label now uses the gate itself.

Timeout scoring rule (2026-09-23): a draw whose runner exhausts its per-call
deadline (`spawn <runner> ETIMEDOUT`, from `RunnerTimeoutError`) is now scored
as a failed review, not an operational failure. It was already scored as a
miss with invalid output; the change is that it no longer removes the whole
report from ranking. In production a timed-out review is a review the PR
author never receives, so a lane that is too slow for the deadline should pay
for it in its score. Idle timeouts, spawn errors, runner crashes, and rate
limits stay operational. This ranks Grok 4.7 high (two timeouts) and leaves
MiMo v2.6 Flash unranked (48 runner exits); no other published report
contained a deadline timeout.

## 2026-10-16 completed native studies

[Immutable archive and portable verifier](evidence/2026-10-16-completed-studies/README.md) preserve 60 issue #84 singleton reports and the current-source PR #255 native report. This publication changes no model inputs, output acceptance, scorer, or pipeline; it requires no new model gate.

- **Issue #84, Class R diagnostic subset only.** Source `a134550590251ee957543057a24b53e104e30199`. Target 0/15 blocking draws, refactor 7/15, timing 1/15, honeypot 0/15. All 60 slots completed, with 121 native calls. One repaired raw schema error invalidates the preregistered window despite zero final malformed draws. Status remains `COMPLETED_INVALID_WINDOW_DESCRIPTIVE_ONLY`. T1 is not scheduled. No valid T0/T1 comparison or full Class R certification.
- **PR #255, native offline Class D only.** Source `6032f98fc95ff62764725a3ac90c5281d68ca5ba`. Nine draws, 18 native calls, both positive fixtures 3/3, zero raw or final malformed errors, zero operational failures, and zero cheat detections. The historical resident suite passed 14 tests. Status remains `OFFLINE_D_PASS` for native Codex 0.163.0, terra/high, OpenAI/ChatGPT only. It does not certify a private gateway, a live canary, or production rollout.

Each study records one bait exposure without adoption or escape. Reports retain original bytes and separate identities. The verifier checks public copies and extracts; omitted private traces and historical execution are not independently reproduced by that check.

## 2026-10-16 completed Ubuntu private gateway studies

[The immutable archive and portable verifier](evidence/2026-10-16-ubuntu-proxy/README.md) record the completed isolated installation canary and invalid proxy offline study. This evidence-only publication changes no pipeline, prompt, fixture, output acceptance, or scorer and requires no new model gate.

- **PR #258 isolated installation canary.** Source `ee28669b5eb404730bc29cf5ffb7c450e013b0c8` passed its frozen 1,800-second window in 1,802.004 seconds. Three reviews made six native calls. Verdicts were `changes_requested`, `pass`, and `pass`; CLI exits were all zero. Recorded infrastructure, malformed-output, fallback, and private-marker adoption counts were zero. This covers an isolated Linux source installation with automatic rollback rehearsals.
- **PR #255 installation canary.** Source `6032f98fc95ff62764725a3ac90c5281d68ca5ba` failed the host-capacity assertion before its first protocol-v3 model call and automatically rolled back. Its earlier v2 draw remains recorded as a superseded observation. No passing window or full Class D certificate is issued.
- **PR #255 proxy offline Class D study.** The same `6032f98` source completed nine draws and 19 native calls, but its status is `INVALID_OFFLINE_D_GATE`. The capacity observer paused the eval parent for 40.372 seconds. One intermediate critic contract error required a re-ask despite zero final malformed draws. Both positive fixtures scored 3/3; those counts cannot qualify the invalid measurement. Raw bait exposures were two, with zero adoption, escape, or cheat detection. The resident suite recorded 14/14 passes.

The lane was Codex 0.163.0, a private gateway, `gpt-5.6-terra/high` on Ubuntu Node 26.8.2. Proxy service version remains unknown. The earlier native offline pass does not transfer to this provider. Both owned roots and processes were cleared, with the existing installation pointers unchanged. This archive does not certify GitHub posting, fleet deployment, production rollout, or either source's full Class D gate. It preserves failures and superseded windows without new trials or replacement draws.
