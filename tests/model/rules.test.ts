import { describe, expect, it } from "vitest";
import { placePart, removePart, reorderPart } from "../../src/model/build";
import { validateSequence } from "../../src/model/rules";
import { buildOf, catalog, fullBuild, place, seq } from "./fixture";

const codes = (violations: { code: string }[]) => violations.map((v) => v.code);
const refused = (result: ReturnType<typeof placePart>) => (result.ok ? [] : codes(result.violations));

describe("rules engine", () => {
  it("accepts the default order", () => {
    expect(validateSequence(fullBuild().sequence, catalog)).toEqual([]);
  });

  it("reports a failing order", () => {
    const build = fullBuild();
    const dialFirst = reorderPart(build, build.sequence[2]!.uid, 0);
    expect(validateSequence(dialFirst.sequence, catalog)).toContainEqual(
      expect.objectContaining({ code: "missingRequirement", slot: "dial", stepIndex: 0 }),
    );
    const chapterLate = reorderPart(build, build.sequence[3]!.uid, 6);
    expect(codes(validateSequence(chapterLate.sequence, catalog))).toContain("orderViolation");
  });

  it("refuses a part whose requirement is missing", () => {
    expect(refused(placePart(buildOf(), catalog, "nh35"))).toEqual(["missingRequirement"]);
    expect(refused(placePart(buildOf(), catalog, "strap20"))).toContain("missingRequirement");
  });

  it("flags dependants after a removal", () => {
    const build = fullBuild();
    const noCase = removePart(build, build.sequence[0]!.uid);
    expect(codes(validateSequence(noCase.sequence, catalog))).toContain("missingRequirement");
  });

  it("refuses a duplicate", () => {
    expect(refused(placePart(buildOf("case20"), catalog, "case20"))).toEqual(["duplicate"]);
    const twice = seq(["case", "case20"], ["case", "case20"]);
    expect(codes(validateSequence(twice, catalog))).toContain("duplicate");
  });

  it("checks strap lug width against the case", () => {
    expect(refused(placePart(buildOf("case20"), catalog, "strap22"))).toEqual(["fieldMismatch"]);
    expect(placePart(buildOf("case22"), catalog, "strap22").ok).toBe(true);
    // Changing the case is allowed; the strap is then flagged inline.
    const swapped = place(buildOf("case20", "strap20"), "case22");
    expect(validateSequence(swapped.sequence, catalog)).toContainEqual(
      expect.objectContaining({ code: "fieldMismatch", slot: "strap", params: expect.anything() }),
    );
  });

  it("checks movement functions required by a part", () => {
    expect(refused(placePart(buildOf("case20", "nh35"), catalog, "dayDateDial"))).toEqual(["missingFunction"]);
    expect(placePart(buildOf("case20", "nh36"), catalog, "dayDateDial").ok).toBe(true);
  });
});
