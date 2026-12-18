# Watch configurator — Phase 1: model layer (rule format, build JSON, animation state machine)

## Context
The repo `/Users/oscaralmgren/dev/watchmod-builder-3D` is empty (fresh `git init`, no commits). The goal is a static Three.js + Vite + TypeScript watch configurator for GitHub Pages, with two modes (modding a template, building from a blank watch). The user asked to start with the model layer (rule format, build JSON format, animation state machine) and to review it before anything else is written. This plan therefore covers **Phase 1 only**: project scaffold + `src/model/` + `catalog/rules.json` + Vitest tests. After that I stop and present the formats for review. Render, UI, full catalogue, templates, workflow and README come in Phase 2.

User decisions (2026-12-18):
- Principle name: keep the literal `"<PRINCIPLE NAME>"` placeholder in `rules.json` and list it as an open item.
- Movements: include all 14 (7 base + A variants) and web-verify each in Phase 2. Anything unconfirmed (NH37 is likely) gets `placeholder: true` and is listed in the README.
- Grand Seiko template: reference SBGW231, marked as a placeholder until verified (Phase 2).

Decisions made without asking (documented later in the README):
- Vanilla TypeScript UI (no framework) with a small typed store/event API. This keeps the bundle small and the layers clean.
- Units are millimetres throughout the model. Render uses 1 unit = 1 mm.
- Fonts come from `@fontsource/*` packages, bundled by Vite. Nothing loads from a CDN.
- Assembly rules are kept in their own file, `catalog/rules.json`, separate from the part data.
- `stackOrder` (physical z-stack, used by the tree) is kept separate from `assemblyOrder` (rules). The strap goes lowest (it sits under the case on the wrist), so the dial lands in the middle of the tree.

## Phase 1 deliverables

```
package.json  tsconfig.json  vite.config.ts  vitest.config.ts  .gitignore
catalog/rules.json
src/model/
  types.ts          Part, Movement, Strap, Slot, Build, Customisation, Gradient...
  catalog.ts        load + index catalogue (pure; JSON passed in)
  rules.ts          rules engine: canPlace, validateSequence -> Violation[]
  build.ts          Build ops: add, remove, swap, reorder, clear, resetToTemplate
  diff.ts           diff(buildA, buildB) -> ordered exit/enter ops (swap, reset, clear, undo)
  animation.ts      pure animation state machine (reducer)
  customisation.ts  dial/index/text/gradient/luminous setters + validation
  history.ts        undo/redo (snapshot stack)
  tree.ts           parts tree derivation (stackOrder, dial children)
  serialise.ts      toJSON / fromJSON + schema migration hook
  store.ts          tiny typed store + event emitter (the only mutable state)
tests/model/*.test.ts
```
No Three.js imports in `src/model/`.

---

## 1. Rule format (`catalog/rules.json`)

```jsonc
{
  "principle": "<PRINCIPLE NAME>",          // label only, shown in the UI and README
  "version": 1,
  "defaultDurationMs": 800,
  "slots": [
    { "id": "case",        "assemblyOrder": 10, "stackOrder": 1,  "categories": ["case"],        "outline": "case",        "required": true },
    { "id": "movement",    "assemblyOrder": 20, "stackOrder": 2,  "categories": ["movement"],    "outline": "movement",    "required": true,
      "rules": [{ "type": "requires", "slot": "case" }] },
    { "id": "dial",        "assemblyOrder": 30, "stackOrder": 3,  "categories": ["dial"],        "outline": "dial",        "required": true,
      "rules": [{ "type": "requires", "slot": "movement" }] },
    { "id": "chapterRing", "assemblyOrder": 40, "stackOrder": 4,  "categories": ["chapterRing"], "outline": "chapterRing", "required": false,
      "rules": [{ "type": "requires", "slot": "dial" }] },
    { "id": "hourHand",    "assemblyOrder": 50, "stackOrder": 5,  "categories": ["hand.hour"],
      "rules": [{ "type": "requires", "slot": "dial" }, { "type": "after", "slot": "chapterRing" }] },
    { "id": "minuteHand",  "assemblyOrder": 51, "stackOrder": 6,  "categories": ["hand.minute"],
      "rules": [{ "type": "requires", "slot": "hourHand" }] },
    { "id": "secondHand",  "assemblyOrder": 52, "stackOrder": 7,  "categories": ["hand.second"], "required": false,
      "rules": [{ "type": "requires", "slot": "minuteHand" }] },
    { "id": "crystal",     "assemblyOrder": 60, "stackOrder": 8,  "categories": ["crystal"],     "outline": "crystal",
      "rules": [{ "type": "requires", "slot": "minuteHand" }, { "type": "after", "slot": "secondHand" }] },
    { "id": "crown",       "assemblyOrder": 70, "stackOrder": 10, "categories": ["crown"],
      "rules": [{ "type": "requires", "slot": "movement" }, { "type": "after", "slot": "crystal" }] },
    { "id": "bezel",       "assemblyOrder": 80, "stackOrder": 9,  "categories": ["bezel"],       "outline": "bezel",       "required": false,
      "rules": [{ "type": "requires", "slot": "crystal" }] },
    { "id": "strap",       "assemblyOrder": 90, "stackOrder": 0,  "categories": ["strap"],       "outline": "strap",
      "rules": [
        { "type": "requires", "slot": "case" },
        { "type": "matchField", "field": "lugWidthMm", "slot": "case", "otherField": "lugWidthMm" }
      ] }
  ],
  "global": [
    { "type": "uniquePart" },               // the same partId may not appear twice
    { "type": "maxPerSlot", "max": 1 }      // one part per slot
  ]
}
```

**Rule types** (a closed union in `types.ts`; each one is a pure checker function):

| type | meaning | violation code |
|---|---|---|
| `requires` | the slot must be filled *earlier in the sequence* | `missingRequirement` |
| `after` | if both are present, this one must come later (soft ordering) | `orderViolation` |
| `matchField` | `part[field] === partInSlot[otherField]` | `fieldMismatch` (for example lug width) |
| `requiresFunction` | the movement in `slot` must have `function` (on the *part*, e.g. a day-date dial needs `day-date`) | `missingFunction` |
| `uniquePart` / `maxPerSlot` | no duplicates | `duplicate` |

Parts may also carry their own `requires: RuleRef[]` in `parts.json`, using the same rule union and merged with the slot rules. Example: the SRPG31 dial has `{ "type": "requiresFunction", "slot": "movement", "function": "day-date" }`.

**Engine API** (`rules.ts`):
- `validateSequence(seq, catalog, rules): Violation[]` checks the whole order (used by the sequence editor).
- `canPlace(build, partId): Violation[]` runs before "Lägg till" (Add). Any error blocks the add.
- `Violation = { code, severity: "error"|"warning", stepIndex?, uid?, slot, partId, params }`. The UI maps `code` to i18n strings (sv/en), so the model holds no text.
- Ambiguity rule: `requires` is satisfied only by a part that comes **earlier** in the sequence (the literal reading). A part that is merely present does not count.

---

## 2. Build JSON format (`serialise.ts`)

```jsonc
{
  "schema": "watchmod.build",
  "version": 1,
  "mode": "template",                       // "template" (Mode A) | "blank" (Mode B)
  "templateId": "srpg31",                   // null in Mode B
  "sequence": [                             // assembly order; also the source of truth for "what is on the watch"
    { "uid": "e1", "partId": "case-srpg31",   "slot": "case" },
    { "uid": "e2", "partId": "mov-nh36",      "slot": "movement" },
    { "uid": "e3", "partId": "dial-srpg31",   "slot": "dial" },
    { "uid": "e9", "partId": "strap-nylon-20","slot": "strap",
      "options": { "colour": "#6b6f75", "stitchColour": null } }   // per-part options (strap/hand/case colours)
  ],
  "customisation": {                        // survives a dial swap; it belongs to the build, not to a part
    "luminous": "lightGreen",               // key into catalog luminous table: lightGreen #b8f5c8 | lightBlue #a8d8f0
    "dial": {
      "fill": { "type": "solid", "colour": "#3a3f47" },   // or a Gradient (below)
      "texture": "grain"
    },
    "indices": {
      "defaults": { "shape": "arabic", "colour": "#e8e8e8", "heightMm": 0.6, "lume": true },
      "items": [ { "id": "i12", "position": { "kind": "clock", "hour": 12 } },
                 { "id": "i3",  "position": { "kind": "angle", "deg": 90 }, "colour": "#ffffff" } ]  // per-index overrides
    },
    "texts": [ { "id": "t1", "content": "SEIKO", "fontFamily": "Inter", "sizeMm": 2.2,
                 "colour": "#ffffff", "xMm": 0, "yMm": 6, "rotationDeg": 0 } ]
  }
}
```

**Gradient** (discriminated union; centre is normalised to −1..1 of the dial radius; stops must be ascending in 0..1, with at least 2):
```ts
{ type: "linear",     stops, angleDeg }
{ type: "radial",     stops, centre, radius }
{ type: "sunburst",   stops, centre, rays }        // conic rays
{ type: "concentric", stops, centre, rings }
{ type: "conic",      stops, centre, startAngleDeg }
```

**Templates** (`catalog/templates/*.json`) reuse the same shape: `{ id, name, referenceMovement, metadata: {...}, placeholderFields: [...], build: <Build JSON> }`. Loading a template means deep-cloning `build`. Reset diffs the current build against `template.build`.

**Placeholders:** any catalogue or template object with unconfirmed values has `"placeholder": true` plus `"placeholderFields": ["lugWidthMm", ...]`, so the README list can be generated or checked by a test.

**Validation** (`customisation.ts`, returns `Violation[]`): `heightMm` in [0, 1.5]; text bounding box (estimated from `sizeMm × chars × 0.6`) inside the dial radius; gradient stop order and count; hex format; clock hour 1–12; angle 0–360.

---

## 3. Animation state machine (`animation.ts`, pure reducer, no timers)

The model holds the **committed build** (truth). It changes immediately. Animation is a *view* of change and is described by steps:

```ts
type Step = { uid: string; partId: string; slot: SlotId; kind: "enter" | "exit"; durationMs: number };
type AnimState = {
  phase: "idle" | "playing" | "paused" | "transition";
  steps: Step[];          // the current timeline
  timeMs: number;         // playhead, 0..total
  rate: 1 | -1;
  stopAtMs: number | null;// for step-forward/back: play to the next boundary, then pause
  pending: Step[][];      // queued transitions while one is running
};
```

Two timeline sources:
- **Assembly timeline** = `assemblyTimeline(build.sequence)`: one `enter` step per entry, in sequence order. Used by play, pause, step, scrubber and replay.
- **Transition timeline** = `diff(before, after)`: exits first (top-down, by reverse `stackOrder`), then enters (bottom-up, by sequence order). Used by add, remove, swap, clear, reset and undo/redo.

Events and transitions:

| event | effect |
|---|---|
| `BUILD_CHANGED{before,after}` | `phase = transition`, `steps = diff(...)`, `timeMs = 0`, `rate = 1`. If already in transition, queue it in `pending`. On completion: `steps = assemblyTimeline(after)`, `timeMs = total`, `phase = idle` (or dequeue the next transition). |
| `PLAY` | idle/paused → playing (from 0 if at the end) |
| `PAUSE` | playing → paused |
| `REPLAY` | `timeMs = 0`, playing |
| `STEP_FWD` | `rate = 1`, `stopAtMs` = next step boundary, playing |
| `STEP_BACK` | `rate = -1`, `stopAtMs` = previous boundary, playing (the reverse animation) |
| `SEEK{t}` | paused, `timeMs = clamp(t)` (scrubber) |
| `TICK{dt}` | `timeMs += dt·rate`; on reaching `stopAtMs` or 0/total → paused/idle |

Assembly controls are ignored during `transition`, so a swap can't be scrubbed half-way. Edits during a transition queue up and are never dropped.

Render query (pure): `poses(state): Map<uid, {t: number, kind}>`, where `t = ease(localProgress)` (`easeInOutCubic`). Render interpolates from a per-slot approach offset (for example, the strap comes from the side and the hands from above) to the attach point. `t = 0` means detached and invisible, and only then does render dispose. Parts whose step is not yet reached in the assembly timeline get `t = 0`, which reveals the dashed outline of the empty slot. Duration comes from settings (default 800 ms).

Specific behaviours:
- **Swap** (Mode A and B): `diff` produces `exit(old)` then `enter(new)` in the same slot. The new part keeps the old part's position in the sequence.
- **Reset (Mode A)**: `diff(current, template.build)` runs exits of non-template parts and then enters of the template parts. The reverse order comes from `stackOrder`.
- **Clear (Mode B)**: `diff(current, empty)` runs exits top-down (strap, bezel, crown … case).
- **Add** ("Lägg till"): `canPlace` → append to the sequence → `BUILD_CHANGED`, which animates the enter immediately (the assumption is documented).
- **Reorder** only changes the sequence; the build contents stay the same. No transition runs. The assembly timeline is rebuilt and the violations are recomputed.
- **Undo/redo** (`history.ts`): a snapshot stack of Build JSON (cap 100). Undo emits `BUILD_CHANGED{before: current, after: snapshot}`, so it animates like any other change.

---

## Phase 1 tests (Vitest, `tests/model/`)
rules (valid order, failing order, missing requirement, duplicate, lug-width mismatch, requiresFunction), diff/swap/clear/reset ordering, animation reducer (step fwd/back boundaries, seek, queueing during transition, reverse playback), movement selection (swap in the movement slot), tree ordering (dial in the middle, children = base/indices/texts), index height, text, gradient and hex validation, luminous setting, undo/redo, JSON round-trip for both modes. Tests use small inline fixtures. The real catalogue comes in Phase 2.

## Verification
- `npm install`, `npm test`: all model tests green.
- `npx tsc --noEmit` passes.
- Check that `src/model/` has no `three` imports (simple test that reads the files' import lines).
- Then stop and present: `catalog/rules.json`, the Build JSON example plus types, and the state-machine table, for review before Phase 2.

## Phase 2 (after review, not in this execution)
Full catalogue (parts/movements/straps/templates, with movement facts web-verified and placeholders flagged), `src/render/` (scene, procedural factories, dashed outlines, canvas textures, picking, tweens), `src/ui/` (tree, catalogue panel/bottom sheet, sequence editor, playback, customisation panels, sv/en i18n), `.github/workflows/pages.yml`, README.
