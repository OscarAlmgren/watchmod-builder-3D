/** The bundled catalogue and templates, as the app loads them. */
import { describe, expect, it } from "vitest";
import { catalog, templates } from "../src/data";
import { emptyBuild, placePart } from "../src/model/build";
import { validateCustomisation } from "../src/model/customisation";
import { validateSequence } from "../src/model/rules";
import { fromJSON, toJSON } from "../src/model/serialise";

const parts = [...catalog.parts.values()];
const of = (category: string) => parts.filter((p) => p.category === category);

describe("catalogue", () => {
  it("has all 14 movements on the one attach point", () => {
    const names = of("movement").map((m) => m.name).sort();
    expect(names).toEqual([35, 36, 37, 38, 70, 71, 72].flatMap((n) => [`NH${n}`, `NH${n}A`]).sort());
    expect(of("movement").every((m) => m.attachPoints[0]!.id === "movement" && "source" in m)).toBe(true);
  });

  it("offers real choices", () => {
    expect(new Set(of("hand.hour").map((p) => p.set)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(of("strap").map((p) => p.geometry.params!.type))).toEqual(
      new Set(["rubber", "nylon", "leather", "bracelet"]),
    );
  });

  it("has a strap of every type for every case", () => {
    for (const c of of("case")) {
      expect(of("strap").filter((s) => s.lugWidthMm === c.lugWidthMm), c.id).toHaveLength(4);
    }
  });

  it("gives every case a mount point for every slot and both lugs", () => {
    const wanted = [...catalog.rules.slots.map((s) => s.id), "lug12", "lug6"];
    for (const c of of("case")) {
      expect(c.attachPoints.map((p) => p.id), c.id).toEqual(expect.arrayContaining(wanted));
    }
  });

  it("lists which values are unconfirmed for every placeholder", () => {
    for (const p of parts.filter((x) => x.placeholder)) expect(p.placeholderFields?.length, p.id).toBeGreaterThan(0);
  });

  it("has valid looks on every dial, with text that fits", () => {
    for (const d of of("dial")) {
      const custom = { ...emptyBuild().customisation, ...d.dialDefaults };
      expect(validateCustomisation(custom, d.dimensions.diameterMm! / 2), d.id).toEqual([]);
    }
  });
});

describe.each(templates.map((t) => [t.id, t] as const))("template %s", (_, template) => {
  it("follows the rules and round-trips", () => {
    expect(validateSequence(template.build.sequence, catalog)).toEqual([]);
    expect(fromJSON(toJSON(template.build), catalog)).toEqual({ ok: true, build: template.build });
  });

  it("can be assembled part by part in its own order", () => {
    let build = emptyBuild();
    for (const entry of template.build.sequence) {
      const result = placePart(build, catalog, entry.partId);
      expect(result.ok, entry.partId).toBe(true);
      if (result.ok) build = result.build;
    }
  });

  it("looks the same as its dial does by default", () => {
    const dial = template.build.sequence.find((e) => e.slot === "dial")!;
    const { luminous, ...look } = template.build.customisation;
    expect(look).toEqual(catalog.parts.get(dial.partId)!.dialDefaults);
    expect(luminous).toBe("lightGreen");
  });
});

it("uses the specified movements and keeps the originals as metadata", () => {
  const summary = templates.map((t) => [t.id, t.build.sequence.find((e) => e.slot === "movement")!.partId, t.referenceMovement]);
  expect(summary).toEqual([
    ["skx007", "mov-nh35", "7S26"],
    ["sbgw231", "mov-nh35", "9S64"],
    ["srpg31", "mov-nh36", "4R36"],
  ]);
});
