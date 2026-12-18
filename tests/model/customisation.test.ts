import { describe, expect, it } from "vitest";
import { defaultCustomisation } from "../../src/model/build";
import * as custom from "../../src/model/customisation";
import type { Fill, TextElement } from "../../src/model/types";

const codes = (c: ReturnType<typeof defaultCustomisation>, radius?: number) =>
  custom.validateCustomisation(c, radius).map((v) => v.code);

const text: Omit<TextElement, "id"> = {
  content: "SEIKO", fontFamily: "Inter", sizeMm: 2, colour: "#ffffff", xMm: 0, yMm: 6, rotationDeg: 0,
};
const stops = [{ offset: 0, colour: "#000000" }, { offset: 1, colour: "#ffffff" }];

describe("index height", () => {
  it.each([[0, []], [1.5, []], [-0.1, ["outOfRange"]], [1.6, ["outOfRange"]], [NaN, ["outOfRange"]]])(
    "validates %s mm",
    (heightMm, expected) => {
      expect(codes(custom.setIndexStyle(defaultCustomisation(), { heightMm }, "i3"))).toEqual(expected);
    },
  );

  it("applies to one index or to all", () => {
    let c = custom.setIndexStyle(defaultCustomisation(), { colour: "#ff0000" }, "i3");
    const colourOf = (id: string) => custom.resolveIndex(c, c.indices.items.find((i) => i.id === id)!).colour;
    expect([colourOf("i3"), colourOf("i4")]).toEqual(["#ff0000", "#d9dce1"]);
    c = custom.setIndexStyle(c, { colour: "#00ff00" });
    expect([colourOf("i3"), colourOf("i4")]).toEqual(["#00ff00", "#00ff00"]);
  });

  it("adds, moves and removes indices", () => {
    let c = custom.removeIndex(defaultCustomisation(), "i12");
    c = custom.addIndex(c, { kind: "angle", deg: 45 });
    expect(c.indices.items).toHaveLength(12);
    const id = c.indices.items.at(-1)!.id;
    c = custom.moveIndex(c, id, { kind: "clock", hour: 13 });
    expect(codes(c)).toEqual(["outOfRange"]);
  });
});

describe("text", () => {
  it("must fit inside the dial", () => {
    expect(codes(custom.addText(defaultCustomisation(), text), 14)).toEqual([]);
    expect(codes(custom.addText(defaultCustomisation(), { ...text, yMm: 13.5 }), 14)).toEqual(["textOutsideDial"]);
    const long = { ...text, content: "A".repeat(40) };
    expect(codes(custom.addText(defaultCustomisation(), long), 14)).toEqual(["textOutsideDial"]);
  });

  it("accounts for rotation", () => {
    const wide = { ...text, content: "ABCDEFGHIJ", yMm: 0, xMm: 9 };
    expect(codes(custom.addText(defaultCustomisation(), wide), 14)).toEqual(["textOutsideDial"]);
    expect(codes(custom.addText(defaultCustomisation(), { ...wide, rotationDeg: 90 }), 14)).toEqual([]);
  });
});

describe("gradient", () => {
  const check = (fill: Fill) => codes(custom.setDialFill(defaultCustomisation(), fill));

  it("accepts ascending stops", () => {
    expect(check({ type: "linear", stops, angleDeg: 0 })).toEqual([]);
    expect(check({ type: "sunburst", stops, centre: { x: 0, y: 0 }, rays: 120 })).toEqual([]);
  });

  it("rejects bad stop order, too few stops and bad parameters", () => {
    expect(check({ type: "linear", stops: [...stops].reverse(), angleDeg: 0 })).toEqual(["gradientStops"]);
    expect(check({ type: "linear", stops: stops.slice(0, 1), angleDeg: 0 })).toEqual(["gradientStops"]);
    expect(check({ type: "sunburst", stops, centre: { x: 2, y: 0 }, rays: 1 })).toEqual(["outOfRange", "outOfRange"]);
    expect(check({ type: "solid", colour: "red" })).toEqual(["badColour"]);
  });
});

it("sets the luminous colour for the whole build", () => {
  expect(defaultCustomisation().luminous).toBe("lightGreen");
  expect(custom.setLuminous(defaultCustomisation(), "lightBlue").luminous).toBe("lightBlue");
});
