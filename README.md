# watchmod-builder-3D

Browser-based 3D wristwatch configurator. See [docs/SPEC.md](docs/SPEC.md).

## Status (2026-12-18)

**Phase 1 (model layer) is written and awaiting review.** No renderer, UI, catalogue, templates or
GitHub Pages workflow yet. Do not start Phase 2 before the formats below are approved.

To review:

| What | Where |
|---|---|
| Rule format | [catalog/rules.json](catalog/rules.json), [src/model/rules.ts](src/model/rules.ts) |
| Build JSON format | `Build` in [src/model/types.ts](src/model/types.ts), [src/model/serialise.ts](src/model/serialise.ts) |
| Animation state machine | [src/model/animation.ts](src/model/animation.ts) |

The original Phase 1 plan is in [docs/PLAN.md](docs/PLAN.md).

## Run

```sh
npm install
npm test
npm run typecheck
```

## Decisions so far

- Principle name is still the literal `<PRINCIPLE NAME>` (open).
- All 14 NH movements go in the catalogue; unconfirmed ones are marked `placeholder`.
- Grand Seiko template uses reference SBGW231 (unverified, placeholder).
- Vanilla TypeScript UI; millimetres throughout; assembly rules in their own file.
- `requires` means "placed earlier in the sequence", not merely present.
- Removing a part is always allowed; parts that depend on it are flagged inline.
- Changes that would add a validation error are not committed.

## Changes from the plan

- Tree order: the crown sits between case and movement, and the three hands share one group, so the
  dial is exactly in the middle. The planned order did not achieve that.
- `rules.json` has no `required` or `outline` fields.
- The animation machine diffs from what is visible on screen, so an edit during playback cannot make
  parts pop in.

## Open questions

1. Dial customisation belongs to the build and survives a dial swap. Should a dial part instead bring
   its own colour, indices and texts?
2. A removed part that is added again goes last in the sequence, so dependants stay flagged until
   reordered. Is that wanted, or should it go back to its rule position?
