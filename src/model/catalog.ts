import type { Category, Part, RuleSet, SlotDef, SlotId } from "./types";

export interface Catalog {
  parts: ReadonlyMap<string, Part>;
  rules: RuleSet;
}

export interface CatalogData {
  parts: Part[];
  movements?: Omit<Part, "category">[];
  straps?: Omit<Part, "category">[];
  rules: RuleSet;
}

export function createCatalog({ parts, movements = [], straps = [], rules }: CatalogData): Catalog {
  const all: Part[] = [
    ...parts,
    ...movements.map((m) => ({ ...m, category: "movement" as const })),
    ...straps.map((s) => ({ ...s, category: "strap" as const })),
  ];
  const map = new Map<string, Part>();
  for (const part of all) {
    if (map.has(part.id)) throw new Error(`Duplicate part id in catalogue: ${part.id}`);
    slotForCategory(rules, part.category);
    map.set(part.id, part);
  }
  return { parts: map, rules };
}

export function getPart(catalog: Catalog, id: string): Part {
  const part = catalog.parts.get(id);
  if (!part) throw new Error(`Unknown part: ${id}`);
  return part;
}

export function slotForCategory(rules: RuleSet, category: Category): SlotId {
  const slot = rules.slots.find((s) => s.categories.includes(category));
  if (!slot) throw new Error(`No slot accepts category: ${category}`);
  return slot.id;
}

export function getSlot(rules: RuleSet, id: SlotId): SlotDef {
  const slot = rules.slots.find((s) => s.id === id);
  if (!slot) throw new Error(`Unknown slot: ${id}`);
  return slot;
}
