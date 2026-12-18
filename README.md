# watchmod-builder-3D

Browser-based 3D wristwatch configurator (pilot / proof of concept). Three.js, TypeScript and Vite,
as a static single-page app. No backend and no analytics; nothing leaves the browser.
Swedish by default, English as the alternative. Full specification: [docs/SPEC.md](docs/SPEC.md).

Not affiliated with or endorsed by Seiko, Grand Seiko, Namoki or any other brand named here. The
names identify which watches the templates are modelled on. All geometry is procedural.

## Setup

Needs [Bun](https://bun.sh) 1.3 or later. Node is not needed: `bunfig.toml` makes Bun run the tools.

```sh
bun install
bun run dev        # local development server
bun run test       # unit tests
bun run build      # type check and build to dist/
bun run preview    # serve the built dist/ locally
```

`VITE_BASE` sets the base path (default `/watchmod-builder-3D/`). `bun run preview` prints the URL.

## Using it

- **Template (Mode A):** pick SKX007, SBGW231 or SRPG31. Swap parts in the catalogue; change colours,
  dial, indices and texts under *Anpassa*. *Återställ* returns to the template.
- **Blank (Mode B):** *Rensa*, then add parts. Dashed outlines show empty slots. *Ordning* reorders
  the assembly and shows rule errors.
- **3D view:** drag to rotate, click a part to select it. With the view focused: arrows rotate,
  `+`/`-` zoom, `0` resets.
- **Studio:** a more realistic view with softbox reflections, shadows and contact shading. It hides
  outlines and selection lines. It is real-time rendering of the same stylised models, not a photograph.
- **Parts list:** arrows move, Enter selects, Left/Right fold.
- *Exportera* / *Importera* save and load a build as JSON. The last build is kept in `localStorage`.

## Structure

```
catalog/        rules.json, parts.json, movements.json, straps.json, templates/*.json
src/model/      pure TypeScript: rules, build operations, animation state machine, store
src/render/     Three.js: part factories, textures, outlines, viewer
src/ui/         vanilla DOM panels, sv/en strings
src/data.ts     loads the catalogue
tests/          Vitest
```

The model never imports Three.js. UI and renderer change state only through `createStore`.

## Rule format

`catalog/rules.json` holds the principle name, the default animation time per part
(`defaultDurationMs`, 800), one entry per slot and the global rules.

```json
{ "id": "strap", "assemblyOrder": 90, "stackOrder": 0, "categories": ["strap"],
  "rules": [
    { "type": "requires", "slot": "case" },
    { "type": "matchField", "field": "lugWidthMm", "slot": "case", "otherField": "lugWidthMm" }
  ] }
```

| Rule | Meaning |
|---|---|
| `requires` | that slot must be filled **earlier** in the sequence |
| `after` | if both are present, this one comes later |
| `matchField` | the two parts must have equal values |
| `requiresFunction` | the movement must have this function |
| `uniquePart`, `maxPerSlot` (global) | no duplicates |

A part may add its own rules in `requires`. `assemblyOrder` is the normal order, `stackOrder` the
physical stack used by the parts list, and `group` folds slots together there.

## Build JSON format

```json
{ "schema": "watchmod.build", "version": 1, "mode": "template", "templateId": "srpg31",
  "sequence": [
    { "uid": "e1", "partId": "case-srpg31", "slot": "case" },
    { "uid": "e11", "partId": "strap-nylon-20", "slot": "strap", "options": { "colour": "#70757c" } }
  ],
  "customisation": {
    "luminous": "lightGreen",
    "dial": { "fill": { "type": "solid", "colour": "#3a3f47" }, "texture": "grain" },
    "indices": {
      "defaults": { "shape": "arabic", "colour": "#e6e8ea", "heightMm": 0.5, "lume": true },
      "items": [{ "id": "i12", "position": { "kind": "clock", "hour": 12 } }]
    },
    "texts": [{ "id": "t1", "content": "AUTOMATIC", "fontFamily": "Oswald", "sizeMm": 1.2,
                "colour": "#ffffff", "xMm": 0, "yMm": -5, "rotationDeg": 0 }]
  } }
```

`sequence` is both the assembly order and the list of what is on the watch. Fill types are `solid`,
`linear`, `radial`, `sunburst`, `concentric` and `conic`. Index positions are `clock` (1–12) or
`angle`. Imported files are fully checked; rule errors are kept and shown.

## Adding a part or template

**Part:** add an object to `catalog/parts.json` (or `movements.json` / `straps.json`):

- `id`, `name`, `nameSv`, `category`, `dimensions`, `defaultColour`, `attachPoints`, `requires`.
- `geometry.recipe` is one of `case`, `movement`, `dial`, `chapterRing`, `hand`, `crystal`, `crown`,
  `bezel`, `strap`; `geometry.params` tunes it. `glbUrl` is reserved and not loaded yet.
- A **case** must declare an attach point for every slot plus `lug12` and `lug6`: the other parts
  mount there.
- A **dial** should carry `dialDefaults` (its fill, indices and texts).
- Mark anything unconfirmed with `"placeholder": true` and `"placeholderFields"`.

**Template:** add `catalog/templates/<id>.json` (copy an existing one) and import it in `src/data.ts`.
Its dial look must equal that dial's `dialDefaults`. `bun run test` checks all of this.

## Assumptions

Tooling: the spec names npm; this project uses Bun instead.

Behaviour:

- **Lägg till** (Add) puts the part in the model at once, with its animation, and appends it to the
  sequence, where it can be reordered or removed. If the slot is taken, the part is swapped in place.
- A part that would land out of order, e.g. one removed and added again, goes to its normal position.
- `requires` means placed earlier, not merely present.
- Removing a part is always allowed; dependants are flagged inline.
- Changes that would add a validation error are not committed.
- Each dial brings its own colours, indices and texts. Changing dial replaces yours (undo restores);
  the luminous colour is kept.
- Fit is checked only for lug width and movement functions. Diameters are not checked, so a round
  dial can go in the square case.
- Empty-slot outlines show when building from blank; in a template only for parts you have removed.
- Exits play in reverse assembly order, then entries in assembly order. Changes made while parts are
  moving are not queued one by one: the newest state is animated next.
- Assembly playback takes 0.8 s per part, as the spec says. A change (swap, reset, clear, undo) is
  quicker than the spec's figure: parts take 0.36 s and overlap, about 2 s for a whole watch.
- Index height is 0–1.5 mm. Text fit is estimated from size × length.

Open items and unverified values:

- **Assembly principle:** still the literal `<PRINCIPLE NAME>`.
- **Lug widths:** SKX007 22 mm (third-party sources agree; no Seiko page read). SRPG31 20 mm and
  SBGW231 19 mm are listed by Seiko.
- **Luminous default:** light green, also for SRPG31 (unconfirmed). The two colours are approximate.
- **SKX007:** 42.5 mm, lug-to-lug 46 mm, thickness 13.3 mm (sources vary 13–13.6); bezel geometry.
- **SBGW231:** the reference choice itself; thickness is 11.7 mm as specified, while Grand Seiko
  pages list 11.6 mm; crown size, hand shape.
- **SRPG31:** bezel geometry, crown size, hand shape; strap colour (listings say both black and grey).
- **P1 Retro case:** 47.6 × 47 × 13 mm as specified, not verified (the product page could not be read,
  and a search summary gave quite different figures). Lug width 22 mm and lug-to-lug 52 mm are guesses.
- **Dials, crystals, chapter rings, crowns, bezels, hands:** dimensions are estimates for the model.
- **Straps:** lengths and thicknesses, except the 195 mm croc strap.
- **Movement `source`:** read as "the template here that first uses it", otherwise `null`.
- **Models** are stylised procedural shapes, not measured replicas. No brand logos.

Movements (all 27.40 mm × 5.32 mm, automatic, hacking, hand-wind):

| Calibre | Extra | Status |
|---|---|---|
| NH35A | date | confirmed |
| NH36A | day-date | confirmed |
| NH37, NH37A | 24-hour hand, no date | placeholder |
| NH38A | open heart | confirmed |
| NH72A | skeleton | confirmed (maker's spec sheet) |
| NH35, NH36, NH38, NH72 | as the A variant | placeholder (A difference not confirmed) |
| NH70, NH70A, NH71, NH71A | skeleton | placeholder |

## GitHub Pages

1. In the repository: **Settings → Pages → Source: GitHub Actions**. A private repository needs a
   paid GitHub plan; on the free plan it must be public.
2. Push to `main`. [.github/workflows/pages.yml](.github/workflows/pages.yml) installs with Bun, runs the
   tests and the build, and deploys `dist/`.

There are no routes, so no SPA fallback is needed.

## Not done

- `glbUrl` models are not loaded; everything is procedural.
- Automated tests cover the model, catalogue and resource pool, not the renderer or UI.
- Verified in Chrome only, where it held 60 fps on one Mac with integrated graphics. Firefox, Safari
  and physical phones are untested.
