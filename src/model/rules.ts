import { getSlot, type Catalog } from "./catalog";
import type { Rule, SequenceEntry, Violation } from "./types";

type RuleViolation = Pick<Violation, "code" | "params">;

function check(rule: Rule, seq: SequenceEntry[], index: number, catalog: Catalog): RuleViolation | null {
  const otherIndex = seq.findIndex((e, i) => i !== index && e.slot === rule.slot);
  const other = seq[otherIndex];

  switch (rule.type) {
    case "requires":
      // Literal reading: the required part must come earlier, not merely be present.
      return other && otherIndex < index ? null : { code: "missingRequirement", params: { requires: rule.slot } };
    case "after":
      return other && otherIndex > index ? { code: "orderViolation", params: { after: rule.slot } } : null;
    case "matchField": {
      if (!other) return null; // absence is `requires`' job
      const own = catalog.parts.get(seq[index]!.partId)?.[rule.field];
      const theirs = catalog.parts.get(other.partId)?.[rule.otherField];
      return own !== undefined && own === theirs
        ? null
        : { code: "fieldMismatch", params: { field: rule.field, actual: own ?? "?", expected: theirs ?? "?" } };
    }
    case "requiresFunction": {
      if (!other) return { code: "missingRequirement", params: { requires: rule.slot } };
      const functions = catalog.parts.get(other.partId)?.functions ?? [];
      return functions.includes(rule.function)
        ? null
        : { code: "missingFunction", params: { function: rule.function, slot: rule.slot } };
    }
  }
}

/** Every violation in the whole assembly order, for inline display. */
export function validateSequence(seq: SequenceEntry[], catalog: Catalog): Violation[] {
  const violations: Violation[] = [];
  seq.forEach((entry, stepIndex) => {
    const at = { severity: "error" as const, stepIndex, slot: entry.slot, partId: entry.partId };
    const part = catalog.parts.get(entry.partId);
    if (!part) {
      violations.push({ ...at, code: "unknownPart", params: {} });
      return;
    }
    // A slot rule and a part rule can find the same thing; report it once.
    const found = new Map<string, RuleViolation>();
    for (const rule of [...(getSlot(catalog.rules, entry.slot).rules ?? []), ...(part.requires ?? [])]) {
      const violation = check(rule, seq, stepIndex, catalog);
      if (violation) found.set(JSON.stringify(violation), violation);
    }
    for (const violation of found.values()) violations.push({ ...at, ...violation });
    const earlier = seq.slice(0, stepIndex);
    for (const rule of catalog.rules.global) {
      const duplicate =
        rule.type === "uniquePart"
          ? earlier.some((e) => e.partId === entry.partId)
          : earlier.filter((e) => e.slot === entry.slot).length >= rule.max;
      if (duplicate) {
        violations.push({ ...at, code: "duplicate", params: { rule: rule.type } });
        break;
      }
    }
  });
  return violations;
}
