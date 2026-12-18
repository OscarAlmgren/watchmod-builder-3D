import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emptyBuild, setPartOptions } from "../../src/model/build";
import { addText, setDialFill } from "../../src/model/customisation";
import { fromJSON, toJSON } from "../../src/model/serialise";
import type { Build } from "../../src/model/types";
import { buildOf, catalog, fullBuild } from "./fixture";

const templateBuild = (): Build => {
  let build = fullBuild();
  build = setPartOptions(build, build.sequence.at(-1)!.uid, { colour: "#6b6f75", stitchColour: null });
  build.mode = "template";
  build.templateId = "srpg31";
  build.customisation = addText(
    setDialFill(build.customisation, {
      type: "radial",
      stops: [{ offset: 0, colour: "#000000" }, { offset: 1, colour: "#ffffff" }],
      centre: { x: 0, y: 0 },
      radius: 1,
    }),
    { content: "SEIKO", fontFamily: "Inter", sizeMm: 2, colour: "#ffffff", xMm: 0, yMm: 6, rotationDeg: 0 },
  );
  return build;
};

describe("JSON", () => {
  it.each([
    ["template", templateBuild()],
    ["blank", buildOf("case20", "nh35")],
    ["empty", emptyBuild()],
  ])("round-trips a %s build", (_, build) => {
    expect(fromJSON(toJSON(build), catalog)).toEqual({ ok: true, build });
  });

  const tampered = (mutate: (b: any) => void) => {
    const data = JSON.parse(toJSON(templateBuild()));
    mutate(data);
    const result = fromJSON(JSON.stringify(data), catalog);
    return result.ok ? "ok" : `${result.error.code} ${result.error.path}`;
  };

  it("rejects malformed input", () => {
    expect(fromJSON("{", catalog)).toMatchObject({ ok: false, error: { code: "invalidJson" } });
    expect(fromJSON("null", catalog)).toMatchObject({ ok: false, error: { code: "wrongSchema" } });
    expect(tampered((b) => (b.version = 2))).toBe("unsupportedVersion version");
    expect(tampered((b) => (b.sequence = {}))).toBe("invalidShape build.sequence");
    expect(tampered((b) => (b.sequence[0].partId = "nope"))).toBe("invalidShape build.sequence[0].partId");
    expect(tampered((b) => (b.sequence[0].slot = "dial"))).toBe("invalidShape build.sequence[0].slot");
    expect(tampered((b) => (b.sequence[1] = { ...b.sequence[0] }))).toBe("invalidShape build.sequence[1].uid");
    expect(tampered((b) => (b.sequence[10].options.colour = "url(x)"))).toBe(
      "invalidShape build.sequence[10].options.colour",
    );
    expect(tampered((b) => (b.customisation.dial.fill.type = "toString"))).toBe(
      "invalidShape build.customisation.dial.fill.type",
    );
    expect(tampered((b) => delete b.customisation.indices.items[0].position)).toContain("position");
  });

  it("keeps rule violations, which are shown inline", () => {
    expect(tampered((b) => b.sequence.reverse())).toBe("ok");
  });
});

it("keeps the model free of Three.js", () => {
  const dir = new URL("../../src/model/", import.meta.url);
  for (const file of readdirSync(dir)) {
    expect(readFileSync(new URL(file, dir), "utf8"), file).not.toMatch(/from ["']three/);
  }
});
