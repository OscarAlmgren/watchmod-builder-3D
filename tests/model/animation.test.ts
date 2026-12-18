import { describe, expect, it } from "vitest";
import { animReducer, initAnim, poses, stepNumber, totalMs, type AnimEvent, type AnimState } from "../../src/model/animation";
import { seq } from "./fixture";

const a = seq(["case", "case20"], ["movement", "nh35"], ["dial", "dial"]);
const b = seq(["case", "case20"], ["movement", "nh36"], ["dial", "dial"]);

const run = (state: AnimState, ...events: AnimEvent[]) => events.reduce(animReducer, state);
const tick = (dtMs: number): AnimEvent => ({ type: "TICK", dtMs });
const presence = (state: AnimState) =>
  Object.fromEntries(poses(state).map((p) => [p.entry.partId, Math.round(p.presence * 100) / 100]));
const start = () => initAnim(a, 100);

describe("assembly playback", () => {
  it("starts fully assembled and replays in order", () => {
    expect(presence(start())).toEqual({ case20: 1, nh35: 1, dial: 1 });
    const state = run(start(), { type: "REPLAY" }, tick(150));
    expect(presence(state)).toEqual({ case20: 1, nh35: 0.5, dial: 0 });
    expect(run(state, tick(1000)).phase).toBe("idle");
  });

  it("steps back with the reverse animation and forward again", () => {
    let state = run(start(), { type: "STEP_BACK" }, tick(50));
    expect(presence(state).dial).toBe(0.5);
    state = run(state, tick(500));
    expect(state).toMatchObject({ phase: "paused", timeMs: 200 });
    expect(presence(state).dial).toBe(0);
    state = run(state, { type: "STEP_FWD" }, tick(500));
    expect(state).toMatchObject({ phase: "idle", timeMs: 300 });
  });

  it("advances two steps on a double press", () => {
    const state = run(start(), { type: "STEP_BACK" }, { type: "STEP_BACK" }, tick(500));
    expect(state.timeMs).toBe(100);
  });

  it("does nothing when stepping past either end", () => {
    expect(run(start(), { type: "STEP_FWD" })).toEqual(start());
    const zero = run(start(), { type: "SEEK", timeMs: 0 });
    expect(run(zero, { type: "STEP_BACK" })).toBe(zero);
  });

  it("scrubs, clamps, pauses and resumes", () => {
    expect(run(start(), { type: "SEEK", timeMs: -5 }).timeMs).toBe(0);
    expect(run(start(), { type: "SEEK", timeMs: 9999 }).timeMs).toBe(totalMs(start()));
    const paused = run(start(), { type: "REPLAY" }, tick(120), { type: "PAUSE" }, tick(500));
    expect(paused).toMatchObject({ phase: "paused", timeMs: 120 });
    expect(run(paused, { type: "PLAY" }, tick(10)).timeMs).toBe(130);
  });
});

describe("transitions", () => {
  const swap: AnimEvent = { type: "BUILD_CHANGED", sequence: b };

  it("animates the old part out, then the new one in", () => {
    let state = run(start(), swap);
    expect(state.phase).toBe("transition");
    expect(presence(state)).toEqual({ case20: 1, nh36: 0, dial: 1, nh35: 1 });
    state = run(state, tick(45));
    expect(presence(state)).toEqual({ case20: 1, nh36: 0, dial: 1, nh35: 0 });
    state = run(state, tick(45));
    expect(state.phase).toBe("idle");
    expect(presence(state)).toEqual({ case20: 1, nh36: 1, dial: 1 });
  });

  it("overlaps parts, so a transition is much quicker than playback", () => {
    const empty = run(initAnim(a, 800), { type: "BUILD_CHANGED", sequence: [] });
    expect(totalMs(empty)).toBeCloseTo(2 * 64 + 360);
    const mid = run(empty, tick(100));
    expect(stepNumber(mid)).toBe(2);
    expect(poses(mid).filter((p) => p.moving === "exit")).toHaveLength(2);
    expect(run(empty, tick(500)).phase).toBe("idle");
  });

  it("ignores playback controls until done", () => {
    const state = run(start(), swap);
    for (const type of ["PLAY", "PAUSE", "REPLAY", "STEP_BACK", "STEP_FWD"] as const) {
      expect(run(state, { type })).toBe(state);
    }
    expect(run(state, { type: "SEEK", timeMs: 0 })).toBe(state);
  });

  it("plays the newest edit made during a transition next", () => {
    let state = run(start(), swap, { type: "BUILD_CHANGED", sequence: a });
    state = run(state, { type: "BUILD_CHANGED", sequence: b }, { type: "BUILD_CHANGED", sequence: a });
    expect(state.pending).toBe(a);
    state = run(state, tick(200));
    expect(state.phase).toBe("transition");
    expect(state.steps.map((s) => `${s.kind} ${s.entry.partId}`)).toEqual(["exit nh36", "enter nh35"]);
    expect(run(state, tick(200)).phase).toBe("idle");
  });

  it("animates in unassembled parts when edited mid-playback", () => {
    const zero = run(start(), { type: "SEEK", timeMs: 0 });
    const state = run(zero, swap);
    expect(state.steps.map((s) => s.entry.partId)).toEqual(["case20", "nh36", "dial"]);
    expect(Object.values(presence(state))).toEqual([0, 0, 0]);
  });

  it("continues from the current position of a half-way part", () => {
    const half = run(start(), { type: "SEEK", timeMs: 250 });
    const state = run(half, { type: "BUILD_CHANGED", sequence: b });
    expect(presence(state).dial).toBe(0.5);
    expect(state.steps.map((s) => s.entry.partId)).toEqual(["nh35", "nh36", "dial"]);
  });

  it("keeps the playhead when only options change", () => {
    const half = run(start(), { type: "SEEK", timeMs: 150 });
    const coloured = a.map((e) => ({ ...e, options: { colour: "#000000" } }));
    const state = run(half, { type: "BUILD_CHANGED", sequence: coloured });
    expect(state).toMatchObject({ phase: "paused", timeMs: 150 });
    expect(poses(state)[0]!.entry.options).toEqual({ colour: "#000000" });
  });
});
