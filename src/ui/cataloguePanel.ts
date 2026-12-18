/** Catalogue with 3D thumbnails. Parts that cannot be fitted say why, inline. */
import type { Catalog } from "../model/catalog";
import { placePart } from "../model/build";
import type { Store } from "../model/store";
import type { Category, Part, Violation } from "../model/types";
import { button, h, panel } from "./dom";
import { getLang, localName, t, violationText, type Key } from "./i18n";

const SECTIONS: [Key, Category[]][] = [
  ["cat_case", ["case"]],
  ["cat_movement", ["movement"]],
  ["cat_dial", ["dial"]],
  ["cat_chapterRing", ["chapterRing"]],
  ["cat_hands", ["hand.hour", "hand.minute", "hand.second"]],
  ["cat_crystal", ["crystal"]],
  ["cat_crown", ["crown"]],
  ["cat_bezel", ["bezel"]],
  ["cat_strap", ["strap"]],
];

export function cataloguePanel(
  root: HTMLElement,
  store: Store,
  catalog: Catalog,
  thumbnail: (partId: string) => string,
): () => void {
  const open = new Set<Key>(["cat_case", "cat_dial", "cat_strap"]);
  let notice: { partId: string; violations: Violation[] } | null = null;
  let version = 0;
  const parts = [...catalog.parts.values()];

  const refresh = () => {
    version++;
    redraw();
  };

  function card(part: Part): HTMLElement {
    const build = store.getState().history.present;
    const fitted = build.sequence.find((e) => e.partId === part.id);
    const result = fitted ? null : placePart(build, catalog, part.id);
    const slotTaken = build.sequence.some((e) => catalog.rules.slots.find((s) => s.id === e.slot)!.categories.includes(part.category));
    const blocked = result && !result.ok ? result.violations : [];
    const violations = notice?.partId === part.id ? notice.violations : blocked;

    const d = part.dimensions;
    const meta = [
      d.widthMm && part.category === "case" ? `${d.widthMm} × ${d.heightMm} × ${d.thicknessMm} mm` : null,
      d.diameterMm ? `Ø ${d.diameterMm} mm` : null,
      part.lugWidthMm ? t("lugs", { mm: part.lugWidthMm }) : null,
      part.functions?.map((f) => t(`fn_${f}` as Key)).join(", "),
    ].filter(Boolean).join(" · ");

    const action = fitted
      ? button(t("remove"), () => store.remove(fitted.uid), { "data-k": `part:${part.id}` })
      : button(
          t(slotTaken ? "swap" : "add"),
          () => {
            const refused = store.place(part.id);
            notice = refused.length ? { partId: part.id, violations: refused } : null;
            refresh();
          },
          { "data-k": `part:${part.id}`, "aria-disabled": blocked.length ? "true" : undefined, class: "primary" },
        );
    action.setAttribute("aria-label", `${action.textContent}: ${localName(part)}`);

    return h(
      "li",
      { class: fitted ? "card fitted" : "card" },
      h("img", { src: thumbnail(part.id), alt: "", width: 64, height: 64, loading: "lazy" }),
      h(
        "div",
        { class: "info" },
        h("strong", {}, localName(part)),
        h("small", {}, meta),
        part.placeholder ? h("small", { class: "badge" }, t("unconfirmed")) : null,
        fitted ? h("small", { class: "badge" }, `✓ ${t("fitted")}`) : null,
        ...violations.map((v) => h("small", { class: "error", role: "alert" }, violationText(v, localName(part)))),
      ),
      action,
    );
  }

  function sets(): HTMLElement[] {
    const names = [...new Set(parts.flatMap((p) => (p.set ? [p.set] : [])))];
    return names.map((set) => {
      const members = parts.filter((p) => p.set === set);
      const title = localName(members[0]!);
      return button(
        `${t("addSet")}: ${title.split(/[ :]/)[0]}`,
        () => {
          for (const part of members) {
            if (store.getState().history.present.sequence.some((e) => e.partId === part.id)) continue;
            const refused = store.place(part.id);
            if (refused.length) {
              notice = { partId: part.id, violations: refused };
              break;
            }
            notice = null;
          }
          refresh();
        },
        { "data-k": `set:${set}` },
      );
    });
  }

  const redraw = panel(
    root,
    () => JSON.stringify([getLang(), store.getState().history.present.sequence.map((e) => e.partId), version]),
    () =>
      SECTIONS.map(([title, categories]) => {
        const items = parts.filter((p) => categories.includes(p.category));
        const isOpen = open.has(title);
        const details = h(
          "details",
          { open: isOpen },
          h("summary", { "data-k": title }, `${t(title)} (${items.length})`),
          // Thumbnails are only rendered for sections that are open.
          isOpen && title === "cat_hands" ? h("div", { class: "sets" }, ...sets()) : null,
          isOpen ? h("ul", { class: "cards" }, ...items.map(card)) : null,
        );
        details.addEventListener("toggle", () => {
          if (details.open === open.has(title)) return;
          if (details.open) open.add(title);
          else open.delete(title);
          refresh();
        });
        return details;
      }),
  );
  return redraw;
}
