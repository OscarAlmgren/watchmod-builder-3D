/** The assembly order, with reordering and inline rule errors. */
import { getPart, type Catalog } from "../model/catalog";
import { validateSequence } from "../model/rules";
import type { Store } from "../model/store";
import { button, h, panel } from "./dom";
import { getLang, localName, t, violationText, type Key } from "./i18n";

export function sequencePanel(root: HTMLElement, store: Store, catalog: Catalog): () => void {
  return panel(
    root,
    () => JSON.stringify([getLang(), store.getState().history.present.sequence.map((e) => e.partId)]),
    () => {
      const { sequence } = store.getState().history.present;
      const violations = validateSequence(sequence, catalog);
      const principle = h("p", { class: "hint" }, t("principle", { name: catalog.rules.principle }));
      if (!sequence.length) return [principle, h("p", {}, t("noSteps"))];
      return [
        principle,
        h("p", { class: violations.length ? "error" : "ok", role: "status" },
          violations.length ? t("problems", { n: violations.length }) : t("noProblems")),
        h(
          "ol",
          { class: "steps" },
          ...sequence.map((entry, i) => {
            const name = localName(getPart(catalog, entry.partId));
            const move = (to: number, symbol: string, label: Key, disabled: boolean) =>
              button(symbol, () => store.reorder(entry.uid, to), {
                "data-k": `${label}:${entry.uid}`, "aria-label": `${t(label)}: ${name}`, title: t(label), disabled,
              });
            return h(
              "li",
              {},
              h(
                "div",
                { class: "step" },
                button(name, () => store.select(`slot:${entry.slot}`), { class: "link", "data-k": `step:${entry.uid}` }),
                move(i - 1, "↑", "moveUp", i === 0),
                move(i + 1, "↓", "moveDown", i === sequence.length - 1),
                button("✕", () => store.remove(entry.uid), {
                  "data-k": `remove:${entry.uid}`, "aria-label": `${t("remove")}: ${name}`, title: t("remove"),
                }),
              ),
              ...violations.filter((v) => v.stepIndex === i).map((v) => h("small", { class: "error" }, violationText(v, name))),
            );
          }),
        ),
      ];
    },
  );
}
