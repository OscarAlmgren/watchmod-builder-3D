import { getPart, getSlot, slotForCategory, type Catalog } from "./catalog";
import { validateSequence } from "./rules";
import type { Build, Customisation, PartOptions, SequenceEntry, Template, Violation } from "./types";

export function defaultCustomisation(): Customisation {
  return {
    luminous: "lightGreen",
    dial: { fill: { type: "solid", colour: "#1c1f24" }, texture: "smooth" },
    indices: {
      defaults: { shape: "baton", colour: "#d9dce1", heightMm: 0.5, lume: true },
      items: Array.from({ length: 12 }, (_, i) => ({
        id: `i${i + 1}`,
        position: { kind: "clock" as const, hour: i + 1 },
      })),
    },
    texts: [],
  };
}

export function emptyBuild(): Build {
  return {
    schema: "watchmod.build",
    version: 1,
    mode: "blank",
    templateId: null,
    sequence: [],
    customisation: defaultCustomisation(),
  };
}

export type PlaceResult = { ok: true; build: Build } | { ok: false; violations: Violation[] };

function nextUid(sequence: SequenceEntry[]): string {
  return `e${Math.max(0, ...sequence.map((e) => Number(e.uid.slice(1)) || 0)) + 1}`;
}

const orderErrors = (sequence: SequenceEntry[], catalog: Catalog): number =>
  validateSequence(sequence, catalog).filter((v) => v.code === "missingRequirement" || v.code === "orderViolation")
    .length;

/** Keeps the sequence as it is, unless the rule order would fix errors in it. */
function repairOrder(sequence: SequenceEntry[], catalog: Catalog): SequenceEntry[] {
  const order = (e: SequenceEntry) => getSlot(catalog.rules, e.slot).assemblyOrder;
  const normal = [...sequence].sort((a, b) => order(a) - order(b));
  return orderErrors(normal, catalog) < orderErrors(sequence, catalog) ? normal : sequence;
}

/**
 * "Lägg till": adds the part, or swaps it in if its slot is taken (keeping the sequence position).
 * A part that would land out of order, e.g. one removed and added again, goes to its normal position.
 * A new dial brings its own colours, indices and texts.
 * Refused if the placed part itself would break a rule; other parts' violations are shown inline.
 */
export function placePart(build: Build, catalog: Catalog, partId: string): PlaceResult {
  const part = getPart(catalog, partId);
  const slot = slotForCategory(catalog.rules, part.category);
  const index = build.sequence.findIndex((e) => e.slot === slot);

  if (build.sequence[index]?.partId === partId) {
    return {
      ok: false,
      violations: [{ code: "duplicate", severity: "error", params: {}, slot, partId, stepIndex: index }],
    };
  }

  const entry: SequenceEntry = { uid: nextUid(build.sequence), partId, slot };
  const placed = [...build.sequence];
  placed.splice(index === -1 ? placed.length : index, index === -1 ? 0 : 1, entry);
  const sequence = repairOrder(placed, catalog);

  const stepIndex = sequence.indexOf(entry);
  const violations = validateSequence(sequence, catalog).filter(
    (v) => v.stepIndex === stepIndex && v.severity === "error",
  );
  if (violations.length) return { ok: false, violations };

  const customisation =
    slot === "dial"
      ? {
          ...defaultCustomisation(),
          ...structuredClone(part.dialDefaults),
          luminous: build.customisation.luminous,
        }
      : build.customisation;
  return { ok: true, build: { ...build, sequence, customisation } };
}

export function removePart(build: Build, uid: string): Build {
  return { ...build, sequence: build.sequence.filter((e) => e.uid !== uid) };
}

/** Any order is allowed; `validateSequence` reports what is wrong with it. */
export function reorderPart(build: Build, uid: string, toIndex: number): Build {
  const sequence = [...build.sequence];
  const from = sequence.findIndex((e) => e.uid === uid);
  if (from === -1) return build;
  const [entry] = sequence.splice(from, 1);
  sequence.splice(Math.max(0, Math.min(toIndex, sequence.length)), 0, entry!);
  return { ...build, sequence };
}

export function setPartOptions(build: Build, uid: string, options: PartOptions): Build {
  return {
    ...build,
    sequence: build.sequence.map((e) => (e.uid === uid ? { ...e, options: { ...e.options, ...options } } : e)),
  };
}

export function clearBuild(build: Build): Build {
  return { ...emptyBuild(), customisation: build.customisation };
}

export function fromTemplate(template: Template): Build {
  return structuredClone(template.build);
}
