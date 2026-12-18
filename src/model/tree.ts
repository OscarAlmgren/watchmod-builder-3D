/** The parts tree, bottom of the physical stack first, and the node ids used to sync selection. */
import type { Catalog } from "./catalog";
import { indexAngle } from "./customisation";
import type { Build, SlotDef, SlotId } from "./types";

export interface TreeNode {
  id: string;
  kind: "slot" | "group" | "dialBase" | "indices" | "index" | "text";
  /** Slots this node stands for, i.e. what to highlight in 3D. */
  slots: SlotId[];
  /** Index or text id within the dial customisation. */
  targetId?: string;
  partId?: string;
  children: TreeNode[];
}

/** What a 3D raycast hit. */
export interface Pick {
  slot: SlotId;
  indexId?: string;
  textId?: string;
}

export const nodeIdForPick = ({ slot, indexId, textId }: Pick): string =>
  textId ? `text:${textId}` : indexId ? `index:${indexId}` : `slot:${slot}`;

function dialChildren(build: Build): TreeNode[] {
  const { indices, texts } = build.customisation;
  const node = (id: string, kind: TreeNode["kind"], targetId?: string, children: TreeNode[] = []): TreeNode => ({
    id,
    kind,
    slots: ["dial"],
    targetId,
    children,
  });
  return [
    node("dial:base", "dialBase"),
    node(
      "dial:indices",
      "indices",
      undefined,
      [...indices.items]
        .sort((a, b) => indexAngle(a.position) - indexAngle(b.position))
        .map((i) => node(`index:${i.id}`, "index", i.id)),
    ),
    ...texts.map((t) => node(`text:${t.id}`, "text", t.id)),
  ];
}

export function buildTree(build: Build, catalog: Catalog): TreeNode[] {
  const slotNode = (slot: SlotDef): TreeNode => {
    const entry = build.sequence.find((e) => e.slot === slot.id);
    return {
      id: `slot:${slot.id}`,
      kind: "slot",
      slots: [slot.id],
      partId: entry?.partId,
      children: slot.id === "dial" && entry ? dialChildren(build) : [],
    };
  };

  const tree: TreeNode[] = [];
  const groups = new Map<string, TreeNode>();
  for (const slot of [...catalog.rules.slots].sort((a, b) => a.stackOrder - b.stackOrder)) {
    if (!slot.group) {
      tree.push(slotNode(slot));
      continue;
    }
    let group = groups.get(slot.group);
    if (!group) {
      group = { id: `group:${slot.group}`, kind: "group", slots: [], children: [] };
      groups.set(slot.group, group);
      tree.push(group);
    }
    group.slots.push(slot.id);
    group.children.push(slotNode(slot));
  }
  return tree;
}

export function findNode(tree: TreeNode[], id: string): TreeNode | undefined {
  for (const node of tree) {
    const hit = node.id === id ? node : findNode(node.children, id);
    if (hit) return hit;
  }
  return undefined;
}
