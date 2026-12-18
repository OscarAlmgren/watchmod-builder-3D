/** Page layout, header actions and playback. Talks to the model through the store only. */
import { stepNumber, totalMs } from "../model/animation";
import type { Catalog } from "../model/catalog";
import { validateSequence } from "../model/rules";
import { fromJSON, toJSON } from "../model/serialise";
import type { Store } from "../model/store";
import type { Template } from "../model/types";
import type { Viewer } from "../render/viewer";
import { cataloguePanel } from "./cataloguePanel";
import { customisePanel } from "./customisePanel";
import { button, field, h, panel, select, syncValue } from "./dom";
import { getLang, setLang, t, type Key, type Lang } from "./i18n";
import { sequencePanel } from "./sequencePanel";
import { treePanel } from "./treePanel";

type Tab = "catalogue" | "customise" | "sequence";

export function mountApp(
  root: HTMLElement,
  { store, catalog, templates, viewer }: { store: Store; catalog: Catalog; templates: Template[]; viewer: Viewer },
  viewHost: HTMLElement,
): void {
  const mobile = window.matchMedia("(max-width: 860px)");
  let tab: Tab = "catalogue";
  let sheetOpen = !mobile.matches;
  let notice = "";

  const header = h("header");
  const playback = h("div", { class: "playback", role: "group" });
  const problems = h("p", { class: "problems", role: "status" });
  const treeBody = h("div", { class: "tree-body" });
  const treeSummary = h("summary");
  const tree = h("details", { class: "tree", open: !mobile.matches }, treeSummary, treeBody);
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const bodies: Record<Tab, HTMLElement> = {
    catalogue: h("div", { role: "tabpanel", id: "tab-catalogue" }),
    customise: h("div", { role: "tabpanel", id: "tab-customise" }),
    sequence: h("div", { role: "tabpanel", id: "tab-sequence" }),
  };
  const sheet = h("aside", { class: "sheet" }, tabs, ...Object.values(bodies));
  const stageArea = h("main", { class: "stage" }, viewHost, playback, problems);
  root.replaceChildren(header, tree, stageArea, sheet);

  // --- Header ----------------------------------------------------------------
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  file.addEventListener("change", async () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (!chosen) return;
    const result = fromJSON(await chosen.text(), catalog);
    notice = result.ok ? "" : t("importFailed", { path: result.error.path || result.error.code });
    if (result.ok) store.load(result.build);
    else refresh();
  });

  const download = () => {
    const url = URL.createObjectURL(new Blob([toJSON(store.getState().history.present)], { type: "application/json" }));
    h("a", { href: url, download: "watch-build.json" }).click();
    URL.revokeObjectURL(url);
  };

  const currentTemplate = () => templates.find((x) => x.id === store.getState().history.present.templateId);

  const drawHeader = panel(header, getLang, (bind) => {
    const model = select("model", [...templates.map((x): [string, string] => [x.id, x.name]), ["", t("blank")]], (id) => {
      const template = templates.find((x) => x.id === id);
      if (template) store.load(template.build);
      else store.clear();
    });
    const reset = button(t("reset"), () => {
      const template = currentTemplate();
      if (template) store.load(template.build);
    }, { "data-k": "reset" });
    const undo = button(t("undo"), () => store.undo(), { "data-k": "undo" });
    const redo = button(t("redo"), () => store.redo(), { "data-k": "redo" });
    const language = select("lang", [["sv", "Svenska"], ["en", "English"]], (value) => {
      setLang(value as Lang);
      localStorage.setItem("watchmod.lang", value);
      refresh();
    });
    bind(() => {
      const { history } = store.getState();
      syncValue(model, history.present.templateId ?? "");
      syncValue(language, getLang());
      reset.disabled = !currentTemplate();
      undo.disabled = !history.past.length;
      redo.disabled = !history.future.length;
    });
    return [
      h("h1", {}, t("title")),
      field(t("model"), model),
      reset,
      button(t("clear"), () => store.clear(), { "data-k": "clear", class: "clear" }),
      undo,
      redo,
      button(t("export"), download, { "data-k": "export" }),
      button(t("import"), () => file.click(), { "data-k": "import" }),
      file,
      field(t("language"), language),
    ];
  });

  // --- Playback --------------------------------------------------------------
  const drawPlayback = panel(playback, getLang, (bind) => {
    playback.setAttribute("aria-label", t("playback"));
    const icon = (symbol: string, label: Key, onclick: () => void) =>
      button(symbol, onclick, { "data-k": label, "aria-label": t(label), title: t(label) });
    const play = icon("▶", "play", () => {
      store.animate({ type: store.getState().anim.phase === "playing" ? "PAUSE" : "PLAY" });
    });
    const scrubber = h("input", { type: "range", min: 0, step: 10, "data-k": "scrub", "aria-label": t("timeline") });
    scrubber.addEventListener("input", () => store.animate({ type: "SEEK", timeMs: scrubber.valueAsNumber }));
    const count = h("output");
    const buttons = [
      icon("⏮", "stepBack", () => store.animate({ type: "STEP_BACK" })),
      play,
      icon("⏭", "stepForward", () => store.animate({ type: "STEP_FWD" })),
      icon("↻", "replay", () => store.animate({ type: "REPLAY" })),
    ];
    const studio = button(t("studio"), () => {
      viewer.setStudio(!viewer.isStudio());
      localStorage.setItem("watchmod.studio", viewer.isStudio() ? "1" : "0");
      drawPlayback();
    }, { "data-k": "studio", class: "studio", title: t("studioHint") });
    bind(() => {
      studio.setAttribute("aria-pressed", String(viewer.isStudio()));
      const { anim } = store.getState();
      const playing = anim.phase === "playing";
      play.textContent = playing ? "⏸" : "▶";
      play.setAttribute("aria-label", t(playing ? "pause" : "play"));
      play.title = t(playing ? "pause" : "play");
      scrubber.max = String(totalMs(anim));
      scrubber.value = String(anim.timeMs);
      for (const element of [...buttons, scrubber]) element.disabled = anim.phase === "transition";
      count.textContent = t("stepOf", { n: stepNumber(anim), total: anim.steps.length });
    });
    return [...buttons, scrubber, count, icon("⌖", "resetView", viewer.resetView), studio];
  });

  // --- Tabs / bottom sheet ---------------------------------------------------
  const drawTabs = panel(tabs, () => `${getLang()}:${tab}:${sheetOpen}`, () => {
    const names: Tab[] = ["catalogue", "customise", "sequence"];
    const choose = (name: Tab) => {
      tab = name;
      sheetOpen = true;
      refresh();
    };
    return [
      ...names.map((name, i) =>
        button(t(name), () => choose(name), {
          role: "tab", "data-k": `tab:${name}`, "aria-selected": String(tab === name), "aria-controls": `tab-${name}`,
          tabindex: tab === name ? 0 : -1,
          onkeydown: (e: KeyboardEvent) => {
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            choose(names[(i + step + names.length) % names.length]!);
            tabs.querySelector<HTMLElement>(`[data-k="tab:${tab}"]`)?.focus();
          },
        }),
      ),
      button(sheetOpen ? "▼" : "▲", () => {
        sheetOpen = !sheetOpen;
        refresh();
      }, { class: "collapse", "data-k": "collapse", "aria-expanded": String(sheetOpen), "aria-label": t(sheetOpen ? "closePanel" : "openPanel") }),
    ];
  });

  const panels: Record<Tab, () => void> = {
    catalogue: cataloguePanel(bodies.catalogue, store, catalog, viewer.thumbnail),
    customise: customisePanel(bodies.customise, store, catalog),
    sequence: sequencePanel(bodies.sequence, store, catalog),
  };
  const drawTree = treePanel(treeBody, store, catalog);

  function refresh() {
    document.documentElement.lang = getLang();
    document.title = t("title");
    viewer.canvas.setAttribute("aria-label", t("view3d"));
    treeSummary.textContent = t("tree");
    drawHeader();
    drawTabs();
    sheet.classList.toggle("open", sheetOpen);
    for (const [name, body] of Object.entries(bodies)) body.hidden = name !== tab || !sheetOpen;
    if (sheetOpen) panels[tab]();
    drawTree();
    drawPlayback();
    const count = validateSequence(store.getState().history.present.sequence, catalog).length;
    problems.textContent = notice || (count ? t("problems", { n: count }) : "");
  }

  store.subscribe((state, previous) => {
    // Animation frames only move the playhead; leave the rest of the page alone.
    if (state.history === previous.history && state.selection === previous.selection) drawPlayback();
    else refresh();
  });
  mobile.addEventListener("change", () => {
    sheetOpen = !mobile.matches;
    tree.open = !mobile.matches;
    refresh();
  });
  refresh();
}
