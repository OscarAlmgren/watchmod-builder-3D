/** Pure setters and validation for dial, index, text, gradient and luminous settings. */
import type {
  Customisation, DialIndex, Fill, IndexPosition, IndexStyle, Luminous, TextElement, Violation,
} from "./types";

export const INDEX_HEIGHT_MM = { min: 0, max: 1.5 } as const;
/** Rough average glyph width relative to the font size, used for the fits-on-dial estimate. */
const GLYPH_ASPECT = 0.6;

export const isHexColour = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);

export const setLuminous = (c: Customisation, luminous: Luminous): Customisation => ({ ...c, luminous });

export const setDialFill = (c: Customisation, fill: Fill): Customisation => ({
  ...c,
  dial: { ...c.dial, fill },
});

// --- Indices -----------------------------------------------------------------

export const indexAngle = (p: IndexPosition): number => (p.kind === "clock" ? (p.hour % 12) * 30 : p.deg);

export const resolveIndex = (c: Customisation, index: DialIndex): DialIndex & IndexStyle => ({
  ...c.indices.defaults,
  ...index,
});

/** With `indexId`, overrides one index. Without it, applies to all and drops their overrides. */
export function setIndexStyle(c: Customisation, patch: Partial<IndexStyle>, indexId?: string): Customisation {
  const { defaults, items } = c.indices;
  if (indexId !== undefined) {
    return {
      ...c,
      indices: { defaults, items: items.map((i) => (i.id === indexId ? { ...i, ...patch } : i)) },
    };
  }
  const cleared = items.map((item) => {
    const copy = { ...item };
    for (const key of Object.keys(patch) as (keyof IndexStyle)[]) delete copy[key];
    return copy;
  });
  return { ...c, indices: { defaults: { ...defaults, ...patch }, items: cleared } };
}

function nextId(prefix: string, items: { id: string }[]): string {
  return `${prefix}${Math.max(0, ...items.map((i) => Number(i.id.slice(prefix.length)) || 0)) + 1}`;
}

export function addIndex(c: Customisation, position: IndexPosition): Customisation {
  const item = { id: nextId("i", c.indices.items), position };
  return { ...c, indices: { ...c.indices, items: [...c.indices.items, item] } };
}

export const removeIndex = (c: Customisation, id: string): Customisation => ({
  ...c,
  indices: { ...c.indices, items: c.indices.items.filter((i) => i.id !== id) },
});

export const moveIndex = (c: Customisation, id: string, position: IndexPosition): Customisation => ({
  ...c,
  indices: { ...c.indices, items: c.indices.items.map((i) => (i.id === id ? { ...i, position } : i)) },
});

// --- Texts -------------------------------------------------------------------

export const addText = (c: Customisation, text: Omit<TextElement, "id">): Customisation => ({
  ...c,
  texts: [...c.texts, { ...text, id: nextId("t", c.texts) }],
});

export const updateText = (c: Customisation, id: string, patch: Partial<TextElement>): Customisation => ({
  ...c,
  texts: c.texts.map((t) => (t.id === id ? { ...t, ...patch, id } : t)),
});

export const removeText = (c: Customisation, id: string): Customisation => ({
  ...c,
  texts: c.texts.filter((t) => t.id !== id),
});

// --- Validation --------------------------------------------------------------

function textFits(t: TextElement, dialRadiusMm: number): boolean {
  const halfWidth = ([...t.content].length * t.sizeMm * GLYPH_ASPECT) / 2;
  const halfHeight = t.sizeMm / 2;
  const a = (-t.rotationDeg * Math.PI) / 180; // clockwise, y up
  return [-1, 1].every((sx) =>
    [-1, 1].every((sy) => {
      const dx = sx * halfWidth;
      const dy = sy * halfHeight;
      const x = t.xMm + dx * Math.cos(a) - dy * Math.sin(a);
      const y = t.yMm + dx * Math.sin(a) + dy * Math.cos(a);
      return Math.hypot(x, y) <= dialRadiusMm;
    }),
  );
}

/** Text fit is only checked when a dial radius is given. */
export function validateCustomisation(c: Customisation, dialRadiusMm?: number): Violation[] {
  const violations: Violation[] = [];
  const fail = (code: Violation["code"], targetId: string, params: Violation["params"] = {}) =>
    violations.push({ code, severity: "error", targetId, params });
  const colour = (value: string, targetId: string) => {
    if (!isHexColour(value)) fail("badColour", targetId, { value });
  };
  const range = (value: number, min: number, max: number, targetId: string, field: string) => {
    if (!(value >= min && value <= max)) fail("outOfRange", targetId, { field, min, max });
  };

  const { fill } = c.dial;
  if (fill.type === "solid") {
    colour(fill.colour, "fill");
  } else {
    const { stops } = fill;
    // Equal offsets are allowed: they make a hard edge.
    const ordered = stops.every((s, i) => s.offset >= (stops[i - 1]?.offset ?? 0) && s.offset <= 1);
    if (stops.length < 2 || !ordered) fail("gradientStops", "fill");
    for (const stop of stops) colour(stop.colour, "fill");
    if (fill.type !== "linear") {
      range(fill.centre.x, -1, 1, "fill", "centre.x");
      range(fill.centre.y, -1, 1, "fill", "centre.y");
    }
    if (fill.type === "radial") range(fill.radius, 0.01, 2, "fill", "radius");
    if (fill.type === "sunburst") range(fill.rays, 2, 720, "fill", "rays");
    if (fill.type === "concentric") range(fill.rings, 1, 200, "fill", "rings");
  }

  const indices = [
    { ...c.indices.defaults, id: "defaults" },
    ...c.indices.items.map((i) => resolveIndex(c, i)),
  ];
  for (const index of indices) {
    colour(index.colour, index.id);
    range(index.heightMm, INDEX_HEIGHT_MM.min, INDEX_HEIGHT_MM.max, index.id, "heightMm");
  }
  for (const { id, position } of c.indices.items) {
    if (position.kind === "angle") range(position.deg, 0, 360, id, "deg");
    else if (!Number.isInteger(position.hour)) fail("outOfRange", id, { field: "hour", min: 1, max: 12 });
    else range(position.hour, 1, 12, id, "hour");
  }

  for (const text of c.texts) {
    colour(text.colour, text.id);
    range(text.sizeMm, 0.3, 10, text.id, "sizeMm");
    if (dialRadiusMm !== undefined && !textFits(text, dialRadiusMm)) fail("textOutsideDial", text.id);
  }
  return violations;
}
