import type { SequenceEntry } from "./types";

/** Identity of a visible part. Same part in the same slot never re-animates, whatever its uid. */
export function partKey(entry: SequenceEntry): string {
  return `${entry.slot}:${entry.partId}`;
}

export interface Change {
  kind: "enter" | "exit";
  entry: SequenceEntry;
}

/**
 * Animation order for going from one sequence to another: first everything that leaves,
 * in reverse assembly order (disassembly), then everything that arrives, in assembly order.
 */
export function diffSequences(before: SequenceEntry[], after: SequenceEntry[]): Change[] {
  const beforeKeys = new Set(before.map(partKey));
  const afterKeys = new Set(after.map(partKey));
  return [
    ...before
      .filter((e) => !afterKeys.has(partKey(e)))
      .reverse()
      .map((entry) => ({ kind: "exit" as const, entry })),
    ...after.filter((e) => !beforeKeys.has(partKey(e))).map((entry) => ({ kind: "enter" as const, entry })),
  ];
}
