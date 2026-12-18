/** Luminous material, dial fill and gradients, indices, texts and the selected part's colours. */
import { getPart, type Catalog } from "../model/catalog";
import * as custom from "../model/customisation";
import type { Store } from "../model/store";
import type {
  Customisation, Fill, GradientStop, IndexPosition, IndexShape, IndexStyle, Luminous, SlotId, TextElement, Violation,
} from "../model/types";
import { drawFill } from "../render/textures";
import { colourControl } from "./colourControl";
import { button, field, h, panel, select, syncValue, type Bind } from "./dom";
import { getLang, localName, t, violationText, type Key } from "./i18n";

export const FONTS = ["Inter", "Oswald", "Playfair Display"];
const FILL_TYPES = ["solid", "linear", "radial", "sunburst", "concentric", "conic"] as const;

/** A new fill of `type`, keeping the colours of the old one. */
function convertFill(fill: Fill, type: Fill["type"]): Fill {
  const stops: GradientStop[] =
    fill.type === "solid" ? [{ offset: 0, colour: fill.colour }, { offset: 1, colour: "#8a9099" }] : fill.stops;
  const centre = { x: 0, y: 0 };
  switch (type) {
    case "solid": return { type, colour: stops[0]!.colour };
    case "linear": return { type, stops, angleDeg: 0 };
    case "radial": return { type, stops, centre, radius: 1 };
    case "sunburst": return { type, stops, centre, rays: 60 };
    case "concentric": return { type, stops, centre, rings: 10 };
    case "conic": return { type, stops, centre, startAngleDeg: 0 };
  }
}

export function customisePanel(root: HTMLElement, store: Store, catalog: Catalog): () => void {
  let message = "";
  let newPosition = { hour: 1, deg: 45 };
  let drag = 0;
  const status = h("p", { class: "error", role: "alert" });
  const body = h("div");
  root.append(status, body);

  const build = () => store.getState().history.present;
  const current = () => build().customisation;
  const report = (violations: Violation[]) => {
    message = violations.map((v) => violationText(v)).join(" ");
    status.textContent = message;
  };
  const update = (change: (c: Customisation) => Customisation, coalesce?: string) =>
    report(store.customise(change, coalesce));

  const selection = () => store.getState().selection ?? "";
  const selectedIndex = () => (selection().startsWith("index:") ? selection().slice(6) : undefined);
  const selectedText = () => (selection().startsWith("text:") ? selection().slice(5) : current().texts[0]?.id);
  const selectedEntry = () => {
    const slot = selection().startsWith("slot:") ? (selection().slice(5) as SlotId) : null;
    return slot ? build().sequence.find((e) => e.slot === slot) : undefined;
  };

  /** A slider or number input bound to one value; a drag becomes a single undo step. */
  function number(
    k: string, type: "range" | "number", min: number, max: number, step: number,
    get: () => number, set: (value: number, coalesce: string) => void, bind: Bind,
  ): HTMLInputElement {
    const input = h("input", { type, min, max, step, "data-k": k });
    let token = `${k}#${++drag}`;
    input.addEventListener("input", () => {
      if (input.value !== "" && Number.isFinite(input.valueAsNumber)) set(input.valueAsNumber, token);
    });
    input.addEventListener("change", () => (token = `${k}#${++drag}`));
    input.addEventListener("blur", () => (input.value = String(get())));
    bind(() => syncValue(input, get()));
    return input;
  }

  function choice(k: string, label: string, options: [string, string][], get: () => string, set: (v: string) => void, bind: Bind) {
    const element = select(k, options, set);
    bind(() => syncValue(element, get()));
    return field(label, element);
  }

  function luminousSection(bind: Bind) {
    return choice(
      "luminous", t("luminous"), [["lightGreen", t("lightGreen")], ["lightBlue", t("lightBlue")]],
      () => current().luminous, (v) => update((c) => custom.setLuminous(c, v as Luminous)), bind,
    );
  }

  function dialSection(bind: Bind): HTMLElement {
    const fill = current().dial.fill;
    const setFill = (change: (f: Fill) => Fill, coalesce?: string) =>
      update((c) => custom.setDialFill(c, change(c.dial.fill)), coalesce);
    const gradient = () => current().dial.fill as Exclude<Fill, { type: "solid" }>;

    const rows: (HTMLElement | null)[] = [
      choice("fillType", t("fillType"), FILL_TYPES.map((v) => [v, t(v)]), () => current().dial.fill.type,
        (v) => setFill((f) => convertFill(f, v as Fill["type"])), bind),
      choice("texture", t("texture"), [["smooth", t("smooth")], ["grain", t("grain")]], () => current().dial.texture,
        (v) => update((c) => ({ ...c, dial: { ...c.dial, texture: v as "smooth" | "grain" } })), bind),
    ];

    if (fill.type === "solid") {
      rows.push(colourControl("dial", t("colour"), () => (current().dial.fill as { colour: string }).colour,
        (colour, k) => setFill(() => ({ type: "solid", colour }), k), bind));
    } else {
      const swatch = h("canvas", { width: 160, height: 160, class: "preview", role: "img", "aria-label": t("preview") });
      bind(() => drawFill(swatch.getContext("2d")!, 160, gradient()));
      rows.push(swatch);

      const value = (label: string, key: "angleDeg" | "radius" | "rays" | "rings" | "startAngleDeg", min: number, max: number, step: number) =>
        field(label, number(`fill:${key}`, "range", min, max, step,
          () => (gradient() as unknown as Record<string, number>)[key]!,
          (v, k) => setFill((f) => ({ ...f, [key]: v }) as Fill, k), bind));
      if (fill.type === "linear") rows.push(value(t("angle"), "angleDeg", 0, 360, 1));
      if (fill.type === "conic") rows.push(value(t("angle"), "startAngleDeg", 0, 360, 1));
      if (fill.type === "radial") rows.push(value(t("radius"), "radius", 0.05, 2, 0.05));
      if (fill.type === "sunburst") rows.push(value(t("rays"), "rays", 2, 240, 1));
      if (fill.type === "concentric") rows.push(value(t("rings"), "rings", 1, 60, 1));
      if (fill.type !== "linear") {
        for (const axis of ["x", "y"] as const) {
          rows.push(field(t(axis === "x" ? "centreX" : "centreY"), number(`fill:c${axis}`, "range", -1, 1, 0.05,
            () => (gradient() as { centre: { x: number; y: number } }).centre[axis],
            (v, k) => setFill((f) => ({ ...f, centre: { ...(f as { centre: { x: number; y: number } }).centre, [axis]: v } }) as Fill, k), bind)));
        }
      }

      const setStops = (change: (stops: GradientStop[]) => GradientStop[], coalesce?: string) =>
        setFill((f) => ({ ...f, stops: change((f as { stops: GradientStop[] }).stops) }) as Fill, coalesce);
      const setStop = (i: number, patch: Partial<GradientStop>, coalesce?: string) =>
        setStops((stops) => stops.map((s, j) => (j === i ? { ...s, ...patch } : s)), coalesce);
      fill.stops.forEach((_, i) => {
        rows.push(
          colourControl(`stop${i}`, t("stop", { n: i + 1 }), () => gradient().stops[i]!.colour,
            (colour, k) => setStop(i, { colour }, k), bind),
          field(t("position"), number(`stop${i}:offset`, "range", 0, 1, 0.01, () => gradient().stops[i]!.offset,
            (offset, k) => setStop(i, { offset }, k), bind)),
        );
      });
      rows.push(h("div", { class: "row" },
        button(t("addStop"), () => setStops((s) => [...s, { offset: 1, colour: "#ffffff" }]), { "data-k": "addStop" }),
        button(t("removeStop"), () => setStops((s) => s.slice(0, -1)), { "data-k": "removeStop", disabled: fill.stops.length <= 2 }),
      ));
    }
    return h("section", {}, h("h3", {}, t("dialFill")), ...rows);
  }

  function indexSection(bind: Bind): HTMLElement {
    const id = selectedIndex();
    const style = (): IndexStyle => {
      const item = current().indices.items.find((i) => i.id === selectedIndex());
      return item ? custom.resolveIndex(current(), item) : current().indices.defaults;
    };
    const setStyle = (patch: Partial<IndexStyle>, coalesce?: string) =>
      update((c) => custom.setIndexStyle(c, patch, selectedIndex()), coalesce);
    const name = (p: IndexPosition) => (p.kind === "clock" ? t("indexAt", { hour: p.hour }) : t("indexAngle", { deg: Math.round(p.deg) }));

    const height = () => style().heightMm;
    const { min, max } = custom.INDEX_HEIGHT_MM;
    const lume = h("input", { type: "checkbox", "data-k": "lume" });
    lume.addEventListener("change", () => setStyle({ lume: lume.checked }));
    bind(() => (lume.checked = style().lume));

    const position = (kind: "clock" | "angle") =>
      kind === "clock" ? ({ kind, hour: newPosition.hour } as const) : ({ kind, deg: newPosition.deg } as const);
    const positionRow = (kind: "clock" | "angle") => {
      const key = kind === "clock" ? "hour" : "deg";
      const input = number(`new:${kind}`, "number", kind === "clock" ? 1 : 0, kind === "clock" ? 12 : 360, 1,
        () => newPosition[key], (v) => (newPosition = { ...newPosition, [key]: v }), bind);
      return h("div", { class: "row" },
        field(t(kind === "clock" ? "clockHour" : "degrees"), input),
        button(t(kind === "clock" ? "addAtClock" : "addAtAngle"), () => update((c) => custom.addIndex(c, position(kind))), { "data-k": `add:${kind}` }),
        id ? button(t(kind === "clock" ? "moveByClock" : "moveByAngle"), () => update((c) => custom.moveIndex(c, id, position(kind))), { "data-k": `move:${kind}` }) : null,
      );
    };

    return h("section", {},
      h("h3", {}, t("indices")),
      choice("indexTarget", t("indexTarget"),
        [["dial:indices", t("allIndices")], ...current().indices.items.map((i): [string, string] => [`index:${i.id}`, name(i.position)])],
        () => (selectedIndex() ? selection() : "dial:indices"), (v) => store.select(v), bind),
      choice("shape", t("shape"), (["applied", "baton", "arabic"] as const).map((v) => [v, t(v)]), () => style().shape,
        (v) => setStyle({ shape: v as IndexShape }), bind),
      colourControl("index", t("colour"), () => style().colour, (colour, k) => setStyle({ colour }, k), bind),
      field(t("height"), number("height", "range", min, max, 0.05, height, (v, k) => setStyle({ heightMm: v }, k), bind)),
      field(t("height"), number("heightValue", "number", min, max, 0.05, height, (v, k) => setStyle({ heightMm: v }, k), bind)),
      h("label", { class: "check" }, lume, t("lume")),
      id ? button(t("remove"), () => update((c) => custom.removeIndex(c, id)), { "data-k": "removeIndex" }) : null,
      positionRow("clock"),
      positionRow("angle"),
    );
  }

  function textSection(bind: Bind): HTMLElement {
    const id = selectedText();
    const get = () => current().texts.find((x) => x.id === selectedText());
    const set = (patch: Partial<TextElement>, coalesce?: string) => update((c) => custom.updateText(c, id!, patch), coalesce);
    const add = button(t("addText"), () => {
      update((c) => custom.addText(c, { content: "Text", fontFamily: "Inter", sizeMm: 1.4, colour: "#ffffff", xMm: 0, yMm: 3, rotationDeg: 0 }));
      const added = current().texts.at(-1);
      if (added) store.select(`text:${added.id}`);
    }, { "data-k": "addText" });
    const rows: (HTMLElement | null)[] = [h("h3", {}, t("texts")), add];
    const text = get();
    if (!text) return h("section", {}, ...rows);

    const content = h("input", { type: "text", "data-k": "text:content", maxlength: 40 });
    content.addEventListener("input", () => set({ content: content.value }, `content:${id}`));
    content.addEventListener("blur", () => (content.value = get()?.content ?? ""));
    bind(() => syncValue(content, get()?.content ?? ""));

    const value = (label: Key, key: "sizeMm" | "xMm" | "yMm" | "rotationDeg", min: number, max: number, step: number) =>
      field(t(label), number(`text:${key}`, "range", min, max, step, () => get()?.[key] ?? 0, (v, k) => set({ [key]: v }, k), bind));

    rows.push(
      choice("text:select", t("texts"), current().texts.map((x): [string, string] => [x.id, x.content || "–"]),
        () => selectedText() ?? "", (v) => store.select(`text:${v}`), bind),
      field(t("content"), content),
      choice("text:font", t("font"), FONTS.map((f) => [f, f]), () => get()?.fontFamily ?? "", (v) => set({ fontFamily: v }), bind),
      value("size", "sizeMm", 0.5, 6, 0.1),
      value("x", "xMm", -16, 16, 0.25),
      value("y", "yMm", -16, 16, 0.25),
      value("rotation", "rotationDeg", -180, 180, 1),
      colourControl("text", t("colour"), () => get()?.colour ?? "#ffffff", (colour, k) => set({ colour }, k), bind),
      button(t("remove"), () => update((c) => custom.removeText(c, id!)), { "data-k": "removeText" }),
    );
    return h("section", {}, ...rows);
  }

  function partSection(bind: Bind): HTMLElement {
    const entry = selectedEntry();
    if (!entry) return h("p", { class: "hint" }, t("selectPart"));
    const part = getPart(catalog, entry.partId);
    const colour = (key: "colour" | "stitchColour", fallback: string) => () => selectedEntry()?.options?.[key] ?? fallback;
    const set = (key: "colour" | "stitchColour") => (value: string, k: string) =>
      report(store.setOptions(entry.uid, { [key]: value }, k));
    return h("section", {},
      h("h3", {}, `${t("partColour")}: ${localName(part)}`),
      colourControl("part", t("colour"), colour("colour", part.defaultColour), set("colour"), bind),
      part.stitchable ? colourControl("stitch", t("stitching"), colour("stitchColour", "#d8d0c0"), set("stitchColour"), bind) : null,
    );
  }

  const redraw = panel(
    body,
    () => {
      const c = current();
      return JSON.stringify([
        getLang(), selection(), selectedEntry()?.partId, build().sequence.some((e) => e.slot === "dial"),
        c.dial.fill.type, c.dial.fill.type === "solid" ? 0 : c.dial.fill.stops.length,
        c.indices.items.map((i) => i.position), c.texts.map((x) => [x.id, x.content.length > 0]),
      ]);
    },
    (bind) => {
      const hasDial = build().sequence.some((e) => e.slot === "dial");
      // The dial's own colour comes from its fill, so a dial has no separate part colour.
      const showPart = selectedEntry() && selectedEntry()!.slot !== "dial" && selectedEntry()!.slot !== "movement";
      return [
        showPart ? partSection(bind) : h("p", { class: "hint" }, t("selectPart")),
        luminousSection(bind),
        hasDial ? dialSection(bind) : h("p", { class: "hint" }, t("needDial")),
        hasDial ? indexSection(bind) : null,
        hasDial ? textSection(bind) : null,
      ];
    },
  );
  return () => {
    status.textContent = message;
    redraw();
  };
}
