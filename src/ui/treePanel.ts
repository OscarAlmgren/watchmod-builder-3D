/** The parts tree as an ARIA tree: arrows move, Enter selects, Left and Right fold. */
import { getPart, type Catalog } from "../model/catalog";
import { indexAngle } from "../model/customisation";
import type { Store } from "../model/store";
import { buildTree, type TreeNode } from "../model/tree";
import type { Build, SlotId } from "../model/types";
import { h, panel } from "./dom";
import { getLang, localName, t, type Key } from "./i18n";

export function treePanel(root: HTMLElement, store: Store, catalog: Catalog): () => void {
  const collapsed = new Set<string>(["dial:indices"]);
  let focused = "slot:dial";
  let lastSelection: string | null = null;
  let version = 0;

  function label(node: TreeNode, build: Build): string {
    const { indices, texts } = build.customisation;
    switch (node.kind) {
      case "slot": {
        const slot = node.slots[0] as SlotId;
        const name = node.partId ? localName(getPart(catalog, node.partId)) : t("empty");
        return `${t(`slot_${slot}` as Key)}: ${name}`;
      }
      case "group": return t("hands");
      case "dialBase": return t("dialBase");
      case "indices": return t("indices");
      case "index": {
        const item = indices.items.find((i) => i.id === node.targetId)!;
        return item.position.kind === "clock"
          ? t("indexAt", { hour: item.position.hour })
          : t("indexAngle", { deg: Math.round(indexAngle(item.position)) });
      }
      case "text": return t("textNode", { content: texts.find((x) => x.id === node.targetId)!.content });
    }
  }

  const redraw = panel(
    root,
    () => {
      const { history, selection } = store.getState();
      return JSON.stringify([getLang(), history.present.sequence, history.present.customisation, selection, [...collapsed], version]);
    },
    () => {
      const { history, selection } = store.getState();
      const build = history.present;
      const tree = buildTree(build, catalog);
      const visible: { node: TreeNode; parent: string | null }[] = [];
      const walk = (nodes: TreeNode[], parent: string | null) => {
        for (const node of nodes) {
          visible.push({ node, parent });
          if (!collapsed.has(node.id)) walk(node.children, node.id);
        }
      };
      walk(tree, null);
      if (!visible.some((v) => v.node.id === focused)) focused = visible[0]!.node.id;

      const moveFocus = (id: string) => {
        focused = id;
        for (const item of root.querySelectorAll<HTMLElement>("[role=treeitem]")) {
          item.tabIndex = item.dataset.k === id ? 0 : -1;
          if (item.dataset.k === id) item.focus();
        }
      };
      const fold = (id: string, closed: boolean) => {
        if (closed) collapsed.add(id);
        else collapsed.delete(id);
        redraw();
      };

      const onkeydown = (e: KeyboardEvent) => {
        const at = visible.findIndex((v) => v.node.id === focused);
        const { node, parent } = visible[at]!;
        const open = node.children.length > 0 && !collapsed.has(node.id);
        if (e.key === "ArrowDown") moveFocus(visible[Math.min(at + 1, visible.length - 1)]!.node.id);
        else if (e.key === "ArrowUp") moveFocus(visible[Math.max(at - 1, 0)]!.node.id);
        else if (e.key === "Home") moveFocus(visible[0]!.node.id);
        else if (e.key === "End") moveFocus(visible.at(-1)!.node.id);
        else if (e.key === "Enter" || e.key === " ") store.select(node.id);
        else if (e.key === "ArrowRight" && node.children.length) {
          if (open) moveFocus(node.children[0]!.id);
          else fold(node.id, false);
        } else if (e.key === "ArrowLeft") {
          if (open) fold(node.id, true);
          else if (parent) moveFocus(parent);
        } else return;
        e.preventDefault();
      };

      const render = (nodes: TreeNode[]): HTMLElement[] =>
        nodes.map((node) => {
          const folds = node.children.length > 0;
          const closed = collapsed.has(node.id);
          const toggle = h("span", { class: "toggle", "aria-hidden": "true" }, folds ? (closed ? "▸" : "▾") : "");
          if (folds) {
            toggle.addEventListener("click", (e) => {
              e.stopPropagation();
              fold(node.id, !closed);
            });
          }
          const item = h(
            "li",
            {
              role: "treeitem", "data-k": node.id, tabindex: node.id === focused ? 0 : -1,
              "aria-selected": String(node.id === selection), "aria-expanded": folds ? String(!closed) : undefined,
            },
            h("div", { class: node.kind === "slot" && !node.partId ? "node empty" : "node" }, toggle, label(node, build)),
            folds && !closed && h("ul", { role: "group" }, ...render(node.children)),
          );
          item.addEventListener("click", (e) => {
            e.stopPropagation();
            focused = node.id;
            store.select(node.id);
          });
          return item;
        });

      return [h("ul", { role: "tree", "aria-label": t("tree"), onkeydown }, ...render(tree))];
    },
  );

  return () => {
    const { selection, history } = store.getState();
    if (selection !== lastSelection) {
      lastSelection = selection;
      if (selection) {
        // Unfold the way to something picked in 3D.
        const path = (nodes: TreeNode[]): TreeNode[] | null => {
          for (const node of nodes) {
            if (node.id === selection) return [];
            const rest = path(node.children);
            if (rest) return [node, ...rest];
          }
          return null;
        };
        for (const node of path(buildTree(history.present, catalog)) ?? []) collapsed.delete(node.id);
        focused = selection;
        version++;
        redraw();
        root.querySelector(`[data-k="${CSS.escape(selection)}"] > .node`)?.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    redraw();
  };
}
