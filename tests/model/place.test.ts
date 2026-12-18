import { describe, expect, it } from "vitest";
import { removePart, reorderPart } from "../../src/model/build";
import { setLuminous } from "../../src/model/customisation";
import { validateSequence } from "../../src/model/rules";
import type { Build } from "../../src/model/types";
import { buildOf, catalog, fullBuild, FULL_ORDER, place } from "./fixture";

const ids = (build: Build) => build.sequence.map((e) => e.partId);
const without = (build: Build, partId: string) =>
  removePart(build, build.sequence.find((e) => e.partId === partId)!.uid);

describe("adding a part again", () => {
  it.each(["case20", "nh36", "dial", "hour", "crystal"])("puts %s back in its normal position", (partId) => {
    const again = place(without(fullBuild(), partId), partId);
    expect(ids(again)).toEqual(FULL_ORDER);
    expect(validateSequence(again.sequence, catalog)).toEqual([]);
  });

  it("leaves a valid custom order alone", () => {
    expect(ids(buildOf("case20", "strap20", "nh35"))).toEqual(["case20", "strap20", "nh35"]);
  });

  it("repairs a broken order when a part is swapped", () => {
    const build = fullBuild();
    const dialFirst = reorderPart(build, build.sequence[2]!.uid, 0);
    expect(validateSequence(place(dialFirst, "dayDateDial").sequence, catalog)).toEqual([]);
  });
});

describe("changing the dial", () => {
  it("brings the new dial's look and keeps the luminous choice", () => {
    const build = fullBuild();
    build.customisation = setLuminous(build.customisation, "lightBlue");

    const blue = place(build, "blueDial");
    expect(blue.customisation).toEqual({ ...catalog.parts.get("blueDial")!.dialDefaults, luminous: "lightBlue" });
    expect(validateSequence(blue.sequence, catalog)).toEqual([]);

    const plain = place(blue, "dial");
    expect(plain.customisation).toEqual({ ...fullBuild().customisation, luminous: "lightBlue" });
  });
});
