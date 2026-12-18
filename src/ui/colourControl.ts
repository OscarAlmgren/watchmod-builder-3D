/** Picker, hex input, RGB and HSL sliders, and presets for one colour. */
import { hexToHsl, hexToRgb, hslToHex, rgbToHex, type Triple } from "../model/colour";
import { isHexColour } from "../model/customisation";
import { field, h, syncValue, type Bind } from "./dom";
import { t, type Key } from "./i18n";

const PRESETS = ["#101215", "#f4f4f0", "#ece3cc", "#3a3f47", "#1b3a6b", "#1f5c3f", "#7a1f24", "#e8772e", "#c9a54a", "#cfd3da"];
const openSliders = new Set<string>();
let gesture = 0;

export function colourControl(
  k: string,
  label: string,
  get: () => string,
  /** `coalesce` keeps one drag as one undo step. */
  set: (hex: string, coalesce: string) => void,
  bind: Bind,
): HTMLElement {
  let token = `${k}#${++gesture}`;
  const apply = (hex: string) => set(hex.toLowerCase(), token);
  const newGesture = () => (token = `${k}#${++gesture}`);

  const picker = h("input", { type: "color", "data-k": `${k}:picker`, "aria-label": label });
  picker.addEventListener("input", () => apply(picker.value));
  picker.addEventListener("change", newGesture);
  const hex = h("input", { type: "text", "data-k": `${k}:hex`, class: "hex", maxlength: 7, spellcheck: "false" });
  hex.addEventListener("input", () => {
    const value = hex.value.startsWith("#") ? hex.value : `#${hex.value}`;
    if (isHexColour(value)) apply(value);
  });
  hex.addEventListener("blur", () => (hex.value = get()));

  const slider = (name: Key, max: number, id: string) => {
    const input = h("input", { type: "range", min: 0, max, step: 1, "data-k": `${k}:${id}` });
    input.addEventListener("pointerdown", newGesture);
    return { input, row: field(t(name), input) };
  };
  const rgb = [slider("red", 255, "r"), slider("green", 255, "g"), slider("blue", 255, "b")];
  const hsl = [slider("hue", 360, "h"), slider("saturation", 100, "s"), slider("lightness", 100, "l")];
  // HSL loses hue for greys, so the sliders keep their own values while they describe the colour.
  let held: Triple = hexToHsl(get());
  for (const s of rgb) s.input.addEventListener("input", () => apply(rgbToHex(rgb.map((x) => Number(x.input.value)) as Triple)));
  for (const s of hsl) {
    s.input.addEventListener("input", () => {
      held = hsl.map((x) => Number(x.input.value)) as Triple;
      apply(hslToHex(held));
    });
  }

  bind(() => {
    const value = get();
    syncValue(picker, value);
    syncValue(hex, value);
    hexToRgb(value).forEach((v, i) => syncValue(rgb[i]!.input, v));
    if (hslToHex(held) !== value) held = hexToHsl(value);
    held.forEach((v, i) => syncValue(hsl[i]!.input, v));
  });

  const details = h("details", { open: openSliders.has(k) }, h("summary", { "data-k": `${k}:more` }, t("sliders")), ...rgb.map((s) => s.row), ...hsl.map((s) => s.row));
  details.addEventListener("toggle", () => (details.open ? openSliders.add(k) : openSliders.delete(k)));

  return h(
    "fieldset",
    { class: "colour" },
    h("legend", {}, label),
    h("div", { class: "row" }, picker, field(t("hex"), hex)),
    h(
      "div",
      { class: "presets" },
      ...PRESETS.map((colour) =>
        h("button", {
          type: "button", class: "swatch", style: `background:${colour}`, "data-k": `${k}:${colour}`,
          "aria-label": t("preset", { colour }), title: colour,
          onclick: () => (newGesture(), apply(colour)),
        }),
      ),
    ),
    details,
  );
}
