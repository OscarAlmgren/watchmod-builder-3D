import { describe, expect, it, vi } from "vitest";
import { hexToHsl, hexToRgb, hslToHex, rgbToHex } from "../src/model/colour";
import { Scope } from "../src/render/resources";

describe("colour conversion", () => {
  it("converts to RGB and HSL", () => {
    expect(hexToRgb("#ff8000")).toEqual([255, 128, 0]);
    expect(hexToHsl("#ff0000")).toEqual([0, 100, 50]);
    expect(hexToHsl("#808080")).toEqual([0, 0, 50]);
  });

  it("round-trips", () => {
    for (const hex of ["#000000", "#ffffff", "#ece3cc", "#3a3f47", "#e8772e"]) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex);
    }
    expect(hslToHex([120, 100, 50])).toBe("#00ff00");
  });
});

describe("shared GPU resources", () => {
  it("creates once and disposes when the last user is gone", () => {
    const dispose = vi.fn();
    const make = vi.fn(() => ({ dispose }));
    const a = new Scope();
    const b = new Scope();
    expect(a.get("k", make)).toBe(b.get("k", make));
    expect(make).toHaveBeenCalledTimes(1);
    a.dispose();
    expect(dispose).not.toHaveBeenCalled();
    b.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
