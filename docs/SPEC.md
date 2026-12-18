# Specification (as given)

Build a browser-based 3D wristwatch configurator with Three.js (ES modules, Vite, TypeScript preferred). It is a standalone static single-page app for a pilot and proof of concept, hosted on GitHub Pages. The UI language is Swedish by default, with English as the alternative.

## Modes
The app has two modes. They share one part model, one parts tree, one catalogue, and one set of customisation controls.

### Mode A: Modding a standard template
- The user starts from a fully assembled template (see Standard templates).
- The user changes the appearance: dial, indices, text, gradients, hands, straps, and other colours.
- Swapping any component (hands, strap, movement, and so on) is an animation. The old part animates out of the model and the new part animates in. Nothing is swapped instantly.
- Reset returns to the template, animated in reverse.

### Mode B: Building from a blank watch
- The user starts with an empty build. A Clear button (always visible) empties the build with an animation.
- The user picks parts from the catalogue. Each part appears in the 3D view as its own 3D object, mounted as it would be on a watch.
- While a slot is empty, its outline is shown as a dashed "general" wireframe (dial, chapter ring, bezel, case, and so on). The outline shows where a part will go, but it is not filled. The outline must be distinguishable without colour.
- Parts are placed by animation into their attach points. The user can reorder the sequence. The app validates the order against the assembly rules and shows errors inline.
- Playback controls for the assembly animation: play, pause, step forward, step back, and a scrubber. Stepping back reverses the animation.
- Open decision, implemented as an assumption: pressing "Lägg till" (Add) places the part in the model immediately, with its assembly animation. The part is also added to the sequence, so it can be reordered or removed. Document this in the README.

### Both modes
- Every part that enters or leaves the watch animates along an eased tween (about 0.8 s per part, configurable). Parts never appear or disappear without animation.
- The assembly animation can be replayed at any time.

## Layout
- Desktop and wide web view: the catalogue sits on the right side. The 3D view and the parts tree sit to the left.
- Mobile in portrait: the catalogue is a collapsible bottom sheet below the 3D view.
- The catalogue shows each part as a small 3D thumbnail with text.
- Keyboard operable throughout, with visible focus states.

## Parts tree
- A hierarchical tree ordered bottom-up, following the physical stack. The dial sits in the middle of the list.
- The dial's children are the dial base, the indices, and the text elements.
- Selecting a node highlights the part in 3D, and clicking a part in 3D selects its node. The two stay in sync.
- Arrow keys move, Enter selects, Left and Right expand and collapse.

## Assembly rules (domain)
Assembly follows the "<PRINCIPLE NAME: fill in>" principle. Encode the rules as data, not hard-coded logic. Proposed default order (to confirm):
1. Case (caseback side down)
2. Movement, seated in the case
3. Dial, fixed on the movement
4. Chapter ring (where the model has one)
5. Hour, minute, and second hands, in that order
6. Crystal
7. Crown and stem
8. Bezel
9. Strap (requires the case, see Straps)

Rules:
- A part cannot be placed before its `requires` list is satisfied.
- A duplicate part is not allowed.
- If a rule is ambiguous, implement the most literal reading, document the assumption in the README, and continue.

## Movements
Movements are selectable catalogue parts (verify that they exist), all on the same movement attach point:
NH35, NH35A, NH36, NH36A, NH37, NH37A, NH38, NH38A, NH70, NH70A, NH71, NH71A, NH72, NH72A.

Each movement part has `id`, `name`, `dimensions` (diameter, height), `attachPoints`, `functions` (hacking, hand-wind, date, day-date, and so on), `source` (the reference model it was first used in), and `placeholder` (true where dimensions or functions are not confirmed). Do not assume the A-variants differ from their base variants until the differences are confirmed.

The reference movements from the original specification sheets (Seiko 7S26 for SKX007, Grand Seiko 9S64 for the Grand Seiko model, Seiko 4R36 for SRPG31) are kept as `referenceMovement` metadata only. They are not selectable parts.

## Straps
- Straps are selectable catalogue parts in both modes. Types: rubber, nylon, crocodile-embossed leather, and metal bracelet.
- Each strap has `id`, `name`, `material`, `lugWidthMm`, `perimeterMm` or `lengthMm`, `defaultColour`, and `attachPoints` at the lugs.
- Colour is configurable for every strap. Leather straps also have a stitching colour option.
- Swapping a strap is a component swap animation in both modes.
- Validation: a strap's `lugWidthMm` must equal the case's lug width. A mismatch is shown inline, and the strap cannot be added until corrected.
- A strap `requires` the case.

## Dial customisation
1. Dial base colour: a colour picker, HSL and RGB sliders, a hex input, and presets.
2. Index colour: the same controls, applied to all indices or to one selected index.
3. Index height: a free slider in millimetres, measured upward from the dial base surface (for example 0.0 to 1.5 mm). The value is live in 3D and saved in the build. Snap points can be added later.
4. Index shape and placement: applied and baton shapes at minimum. Indices can be added, removed, or moved by clock position (1 to 12) or by angle. Do not add a 24-hour ring as a default index type. If a 24-hour ring is ever needed, it is an optional add-on.
5. Text elements: content, font family, size in mm, colour, position on the dial, and rotation.
6. Gradients, each with colour stops, a direction or centre, and a preview swatch: linear, radial, sunburst (conic rays from the centre, with a configurable ray count), concentric rings, conic.
7. Live preview: changes apply immediately. Gradients and text are rendered to canvas textures and regenerated only when their inputs change.

## Luminous material (LumiBrite)
- Parts with luminous material (indices and hands) have a luminous colour option with two known choices: light green (approx. #b8f5c8) and light blue (approx. #a8d8f0).
- The choice is one setting applied to all luminous parts in the build, and it is saved in the build JSON.
- Default for SRPG31: light green (to be confirmed).

## Standard templates
Each template is a JSON file in `catalog/templates/` that lists its parts, colours, strap, movement, and assembly order.

1. **Seiko SKX007** (Mode A starting point)
   - Movement: NH35 (default). Reference movement 7S26 kept as metadata.
   - Strap: rubber (default). Lug width to be confirmed; expected 22 mm, not verified.
   - Bezel: rotating, unidirectional. Mark as a placeholder if the bezel geometry is not confirmed.

2. **Grand Seiko 9S64 model** (confirm the reference before building)
   - Movement: NH35 (default). Automatic, so the winding description changes from manual to automatic. Reference movement 9S64 kept as metadata. Its power-reserve and accuracy values are not valid for NH35 and are removed from the template.
   - Case: stainless steel, diameter 37.3 mm, thickness 11.7 mm, lug-to-lug 44.3 mm.
   - Crystal: box-shaped sapphire, anti-reflective coating on the inside.
   - Caseback: see-through, six screws.
   - Dial: cream/ivory, approx. #ece3cc, textured.
   - Indices: applied rectangular bars. No luminous material.
   - Hands: dress hands in polished steel, with a thin second hand.
   - Crown: plain, at 3 o'clock.
   - Strap: black crocodile-embossed leather, 19 mm lug width, 195 mm perimeter.
   - Metadata only: water resistance splash-resistant, magnetic resistance 4,800 A/m, weight 61 g.

3. **Seiko SRPG31**
   - Movement: NH36 (day and date wheels both included).
   - Reference movement 4R36 kept as metadata.
   - Case: stainless steel, diameter 39.4 mm, thickness 13.2 mm, lug-to-lug 48.1 mm.
   - Crystal: curved Hardlex.
   - Caseback: see-through, screw-in.
   - Dial: dark slate grey, approx. #3a3f47, textured.
   - Indices: applied Arabic numerals 1–12 with luminous markers. No 24-hour ring.
   - Hands: luminous hour and minute hands, thin second hand with an orange tip.
   - Date window at 3 o'clock with separate day (MON) and date wheels.
   - Crown: plain, at 3 o'clock, no crown guard.
   - Bezel: fixed, not rotating.
   - Strap: grey nylon with metal keepers, 20 mm lug width.
   - Metadata only: water resistance 10 bar, magnetic resistance 4,800 A/m, weight 77.0 g.
   - Placeholder: bezel geometry, crown dimensions, and hand shape are not confirmed.

Every template value that is not confirmed is marked `"placeholder": true` in the JSON and listed in the README.

## Optional catalogue case
- Namoki "P1 Retro" case: a square case with heavily radiused corners and cut-out lugs, probably a homage to the SevenFriday P1 (47.6 × 47 × 13 mm). Not a template. Add as a catalogue case with `placeholder: true` on its dimensions until they are verified against the seller's product page. Its shape is not round, so it needs its own geometry for the case, the dial outline, and the crystal.

## Hosting and delivery
- Pure static single-page app. No backend, no runtime server calls, no accounts, no analytics.
- `npm run build` produces static files in `dist/`.
- Vite `base` is set from an environment variable (`VITE_BASE`), defaulting to `/<repo-name>/`. Use relative asset paths.
- GitHub Pages has no SPA fallback, so use hash-based routing if routes are needed.
- `.github/workflows/pages.yml`: on push to `main`, run `npm ci`, `npm test`, `npm run build`, then deploy `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages`.
- Bundle all fonts and assets locally. No CDN loading at runtime.
- All persistence is client-side. No data leaves the browser.
- Keep the model and render layers free of hosting assumptions, so a backend or accounts can be added later without rewriting them.
- The README documents enabling GitHub Pages (Settings → Pages → Source: GitHub Actions) and running the build locally with `npm run preview`.

## Architecture
- `src/model/`: pure TypeScript, no Three.js imports. Watch, part, movement, and strap types. The parts tree. The assembly sequence and rules engine. Component swap logic. Customisation state. Validation (index height range, text fits inside the dial, gradient stop order, lug width match). Undo and redo. JSON serialisation.
- `src/render/`: Three.js scene, part factories, materials, dashed outline rendering for empty slots, gradient and text canvas textures, raycasting for picking, tweens, camera.
- `src/ui/`: parts tree, catalogue panel (right on desktop, bottom sheet on mobile), sequence editor, Clear button, customisation panels. They talk to the model and render layers only through a small store and event API.
- No global mutable state outside the store.

## Catalogue
- `catalog/parts.json`: every part, with `id`, `name`, `category`, `dimensions`, `mass` (where known), `attachPoints`, `requires`, `defaultColour`, `placeholder` (optional), and `geometry` (procedural recipe; optional `glbUrl`).
- `catalog/movements.json`: the NH movements listed above.
- `catalog/straps.json`: rubber, nylon, crocodile leather, and bracelet.
- `catalog/templates/*.json`: the three standard templates.
- Mode B must offer real choices: at least the eight movements, at least two hand sets, and all four strap types.

## Quality bar
- Unit tests (Vitest) for: the rules engine (valid order, failing order, missing requirement, duplicate), component swap logic, strap lug-width validation, movement selection, tree ordering, selection sync, index height and text validation, gradient validation, luminous colour setting, undo and redo, JSON round-trip for both modes.
- Target 60 fps on a mid-range laptop. Reuse geometry and materials. Dispose GPU resources on removal.
- Works in current Chrome, Firefox, and Safari, on desktop and on a phone in portrait orientation.

## Deliverables
1. Project tree and all source files.
2. Catalogue files and the three templates, as described above.
3. `README.md` with: setup (`npm install`, `npm run dev`, `npm test`), the rule format, the build JSON format, a list of every assumption (including the Add behaviour, the SKX007 lug width, the default luminous colour, and any placeholder values), how to add a part or template, and the GitHub Pages steps.
4. All tests passing, and a short summary of anything unfinished.

Start with the model layer: the rule format, the build JSON format, and the animation state machine. Show them to me before writing the rest.
