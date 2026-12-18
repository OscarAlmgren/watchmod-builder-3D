import { describe, expect, it } from "vitest";
import { emptyBuild } from "../../src/model/build";
import { addText, setLuminous } from "../../src/model/customisation";
import { createStore } from "../../src/model/store";
import { buildTree, findNode, nodeIdForPick } from "../../src/model/tree";
import { catalog, fullBuild } from "./fixture";

const text = {
  content: "SEIKO", fontFamily: "Inter", sizeMm: 2, colour: "#ffffff", xMm: 0, yMm: 6, rotationDeg: 0,
};

describe("parts tree", () => {
  it("is ordered bottom-up with the dial in the middle", () => {
    const ids = buildTree(fullBuild(), catalog).map((n) => n.id);
    expect(ids).toEqual([
      "slot:strap", "slot:case", "slot:crown", "slot:movement", "slot:dial",
      "slot:chapterRing", "group:hands", "slot:crystal", "slot:bezel",
    ]);
    expect(ids.indexOf("slot:dial")).toBe((ids.length - 1) / 2);
  });

  it("gives the dial its base, indices and texts", () => {
    const build = fullBuild();
    build.customisation = addText(build.customisation, text);
    const dial = findNode(buildTree(build, catalog), "slot:dial")!;
    expect(dial.children.map((n) => n.id)).toEqual(["dial:base", "dial:indices", "text:t1"]);
    expect(dial.children[1]!.children).toHaveLength(12);
  });
});

describe("selection sync", () => {
  it("maps a 3D pick to a node that highlights the same thing", () => {
    const build = fullBuild();
    build.customisation = addText(build.customisation, text);
    const tree = buildTree(build, catalog);
    expect(findNode(tree, nodeIdForPick({ slot: "crown" }))!.slots).toEqual(["crown"]);
    expect(findNode(tree, nodeIdForPick({ slot: "dial", indexId: "i3" }))!.targetId).toBe("i3");
    expect(findNode(tree, nodeIdForPick({ slot: "dial", textId: "t1" }))!.targetId).toBe("t1");
    expect(findNode(tree, "group:hands")!.slots).toEqual(["hourHand", "minuteHand", "secondHand"]);
  });

  it("drops a selection whose node disappears", () => {
    const store = createStore(catalog, fullBuild());
    store.select("index:i3");
    store.clear();
    expect(store.getState().selection).toBeNull();
  });
});

describe("store", () => {
  it("animates an added part immediately and lists it in the sequence", () => {
    const store = createStore(catalog, emptyBuild(), 100);
    expect(store.place("case20")).toEqual([]);
    expect(store.getState().anim.phase).toBe("transition");
    expect(store.getState().history.present.sequence.map((e) => e.partId)).toEqual(["case20"]);
    expect(store.place("strap22")).toHaveLength(1);
  });

  it("undoes and redoes, animating the change", () => {
    const store = createStore(catalog, emptyBuild(), 100);
    store.place("case20");
    store.animate({ type: "TICK", dtMs: 1000 });
    store.undo();
    expect(store.getState().history.present.sequence).toEqual([]);
    expect(store.getState().anim.steps.map((s) => s.kind)).toEqual(["exit"]);
    store.redo();
    expect(store.getState().history.present.sequence).toHaveLength(1);
    expect(store.getState().anim.pending).toHaveLength(1); // the redone case
  });

  it("coalesces a slider drag into one undo step", () => {
    const store = createStore(catalog, fullBuild());
    const uid = store.getState().history.present.sequence.at(-1)!.uid;
    for (const colour of ["#111111", "#222222", "#333333"]) store.setOptions(uid, { colour }, "strap");
    expect(store.getState().history.past).toHaveLength(1);
    store.customise((c) => setLuminous(c, "lightBlue"));
    store.undo();
    store.undo();
    expect(store.getState().history.present).toEqual(fullBuild());
  });

  it("does not commit an invalid customisation", () => {
    const store = createStore(catalog, fullBuild());
    const before = store.getState().history.present;
    const violations = store.customise((c) => addText(c, { ...text, yMm: 20 }));
    expect(violations.map((v) => v.code)).toEqual(["textOutsideDial"]);
    expect(store.getState().history.present).toBe(before);
  });
});
