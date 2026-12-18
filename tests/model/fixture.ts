import rules from "../../catalog/rules.json";
import { emptyBuild, placePart } from "../../src/model/build";
import { createCatalog } from "../../src/model/catalog";
import type { Build, Category, Part, RuleSet, SequenceEntry, SlotId } from "../../src/model/types";

const part = (id: string, category: Category, extra: Partial<Part> = {}): Part => ({
  id,
  name: id,
  category,
  dimensions: {},
  attachPoints: [],
  defaultColour: "#cccccc",
  geometry: { recipe: category },
  ...extra,
});

export const catalog = createCatalog({
  rules: rules as RuleSet,
  parts: [
    part("case20", "case", { lugWidthMm: 20 }),
    part("case22", "case", { lugWidthMm: 22 }),
    part("dial", "dial", { dimensions: { diameterMm: 28 } }),
    part("dayDateDial", "dial", {
      dimensions: { diameterMm: 28 },
      requires: [{ type: "requiresFunction", slot: "movement", function: "day-date" }],
    }),
    part("blueDial", "dial", {
      dimensions: { diameterMm: 28 },
      dialDefaults: {
        dial: { fill: { type: "solid", colour: "#1b3a6b" }, texture: "grain" },
        indices: { defaults: { shape: "arabic", colour: "#ffffff", heightMm: 0.6, lume: true }, items: [] },
        texts: [],
      },
    }),
    part("chapter", "chapterRing"),
    part("hour", "hand.hour"),
    part("minute", "hand.minute"),
    part("second", "hand.second"),
    part("crystal", "crystal"),
    part("crown", "crown"),
    part("bezel", "bezel"),
  ],
  movements: [
    part("nh35", "movement", { functions: ["automatic", "date"] }),
    part("nh36", "movement", { functions: ["automatic", "day-date"] }),
  ],
  straps: [
    part("strap20", "strap", { lugWidthMm: 20 }),
    part("nylon20", "strap", { lugWidthMm: 20 }),
    part("strap22", "strap", { lugWidthMm: 22 }),
  ],
});

export const FULL_ORDER = [
  "case20", "nh36", "dial", "chapter", "hour", "minute", "second", "crystal", "crown", "bezel", "strap20",
];

export function place(build: Build, partId: string): Build {
  const result = placePart(build, catalog, partId);
  if (!result.ok) throw new Error(`${partId}: ${result.violations.map((v) => v.code).join()}`);
  return result.build;
}

export const buildOf = (...partIds: string[]): Build => partIds.reduce(place, emptyBuild());
export const fullBuild = (): Build => buildOf(...FULL_ORDER);

export const seq = (...items: [SlotId, string][]): SequenceEntry[] =>
  items.map(([slot, partId], i) => ({ uid: `e${i + 1}`, slot, partId }));
