import { describe, expect, it } from "vitest";
import { clearBuild, setPartOptions } from "../../src/model/build";
import { diffSequences } from "../../src/model/diff";
import { validateSequence } from "../../src/model/rules";
import { buildOf, catalog, fullBuild, FULL_ORDER, place } from "./fixture";

const summary = (changes: ReturnType<typeof diffSequences>) => changes.map((c) => `${c.kind} ${c.entry.partId}`);

describe("component swap", () => {
  it("keeps the sequence position and animates old out, new in", () => {
    const before = fullBuild();
    const after = place(before, "nylon20");
    expect(after.sequence.at(-1)!.partId).toBe("nylon20");
    const movement = place(before, "nh35");
    expect(movement.sequence.map((e) => e.partId)[1]).toBe("nh35");
    expect(summary(diffSequences(before.sequence, movement.sequence))).toEqual(["exit nh36", "enter nh35"]);
  });

  it("selects any movement in the one movement slot", () => {
    const build = place(place(buildOf("case20"), "nh35"), "nh36");
    expect(build.sequence.filter((e) => e.slot === "movement").map((e) => e.partId)).toEqual(["nh36"]);
  });

  it("clears in reverse assembly order", () => {
    const build = fullBuild();
    const changes = diffSequences(build.sequence, clearBuild(build).sequence);
    expect(changes.map((c) => c.entry.partId)).toEqual([...FULL_ORDER].reverse());
    expect(changes.every((c) => c.kind === "exit")).toBe(true);
  });

  it("resets with all exits before all enters", () => {
    const template = fullBuild();
    const modified = place(place(template, "nylon20"), "nh35");
    expect(summary(diffSequences(modified.sequence, template.sequence))).toEqual([
      "exit nylon20", "exit nh35", "enter nh36", "enter strap20",
    ]);
  });

  it("does not animate option changes or a swap back", () => {
    const build = fullBuild();
    const recoloured = setPartOptions(build, build.sequence.at(-1)!.uid, { colour: "#112233" });
    expect(diffSequences(build.sequence, recoloured.sequence)).toEqual([]);
    const swappedBack = place(place(build, "nh35"), "nh36");
    expect(diffSequences(build.sequence, swappedBack.sequence)).toEqual([]);
    expect(validateSequence(swappedBack.sequence, catalog)).toEqual([]);
  });
});
