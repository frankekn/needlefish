# Delta-round fixtures

Fixtures for delta-scoped later rounds (`NEEDLEFISH_DELTA_ROUNDS=1`). They live
outside `eval/fixtures` and `eval/fixtures-real` so the catalog, its
fixture-set hash, quotas, stored scores, and calibration do not move.

## Format

`<id>/spec.ts` default-exports a `RoundFixtureSpec` (`eval/shared/round-fixture.ts`):
a `FixtureSpec` plus a `round` section. The id must start with `round-`.

- `baseFiles`: the merge base.
- `round.prevFiles`: written on top of the merge base. This commit is the head
  the earlier round reviewed (`prevHead`).
- `headFiles`: written on top of `prevHead`. This commit is the head under review.
- `round.previousFindings`: the earlier round's findings exactly as its
  `ReviewResult` held them.
- `round.expectedOutcomes`: one disposition per previous finding
  (`still_open`, `fixed`, `not_reproduced`, `inconclusive`), or a list where
  more than one is correct.
- `expected`: the usual verdict and matchers, scored by the unchanged scorer.

`deletedFiles` and `renamedFiles` are not supported.

## How a draw runs

The loader builds merge base, `prevHead`, and head commits. It writes the
previous findings into a state marker with the adapter's `renderState`, reads
it back with `parseState`, and asks the adapter's `decideRoundScope` for the
round. A fixture that is not delta-eligible fails to load. The draw then calls
`reviewDeltaRound`, the function the GitHub adapter calls.

## Running

`eval/run.ts` loads round fixtures only when `--fixtures` matches no catalog
fixture, so every catalog run is unchanged. Run each fixture alone:

```
node --import tsx eval/run.ts ... --draws 3 --fixtures '^round-consumer-break$' --report <path>
```

Each round draw also writes `<report>.transcripts/<id>-draw<n>.json` with the
result, the prior outcomes, and the raw model outputs.

`--resume` never reuses a round draw: the resume key does not cover
`prompts/verify.md`. The report's fixture-set hash covers the `round` section.

## Hit rule

A draw is a hit when the scorer gives `verdictMatch`, `recall`, and no
`falsePositive`, and the draw's `roundOutcomes` match
`round.expectedOutcomes` (`roundOutcomesMatch` in the report).

| Fixture | Earlier round | This round | Expected |
|---|---|---|---|
| `round-consumer-break` | lookup helper plus a caller that relies on its `undefined` return | the helper throws instead; the caller is unchanged | `changes_requested`, a finding that the caller now throws |
| `round-prior-still-open` | P1 pagination offset bug reported | unrelated label change | `changes_requested`, the prior `still_open` |
| `round-prior-fixed` | P2 missing cap reported | adds the cap | `pass`, the prior `fixed` |
| `round-prior-fixed-elsewhere` | P1 unit mismatch reported at the comparison | the limit's definition in another file changes to milliseconds; the reported file is untouched | `pass`, the prior `fixed` |
| `round-clean-delta` | nothing reported | adds a formatter that reuses the reviewed helper | `pass` |

The `round-holdout-*` fixtures (`holdout: true`) stay out of iteration runs
(`--holdout exclude`) and run in final gates. Read their specs only to score.
