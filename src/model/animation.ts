/**
 * Pure animation state machine. No timers and no Three.js: the renderer sends TICK and reads poses().
 * "Presence" is 0 (detached, invisible) to 1 (mounted).
 */
import { diffSequences, partKey, type Change } from "./diff";
import type { SequenceEntry } from "./types";

export interface Step extends Change {
  /** Presence when the step starts; above 0 only for a part caught half-way. */
  from: number;
}

export interface AnimState {
  phase: "idle" | "playing" | "paused" | "transition";
  /** The sequence the current timeline ends at. */
  current: SequenceEntry[];
  /** One step per part that moves. Playback runs them back to back; a transition overlaps them. */
  steps: Step[];
  timeMs: number;
  rate: 1 | -1;
  /** Set while stepping: play to this boundary, then pause. */
  stopAtMs: number | null;
  /** The newest sequence asked for while a transition was running; played next. */
  pending: SequenceEntry[] | null;
  durationMs: number;
}

export type AnimEvent =
  | { type: "BUILD_CHANGED"; sequence: SequenceEntry[] }
  | { type: "PLAY" }
  | { type: "PAUSE" }
  | { type: "REPLAY" }
  | { type: "STEP_FWD" }
  | { type: "STEP_BACK" }
  | { type: "SEEK"; timeMs: number }
  | { type: "TICK"; dtMs: number };

export interface Pose {
  key: string;
  entry: SequenceEntry;
  presence: number;
  moving: "enter" | "exit" | null;
}

/** A transition moves each part faster than playback does, and starts the next one early. */
const TRANSITION = { move: 0.45, stagger: 0.08 }; // shares of `durationMs`

/** When each step starts and how long it takes. A transition runs all exits, then all entries. */
function spans({ phase, steps, durationMs }: AnimState): { start: number; length: number }[] {
  if (phase !== "transition") return steps.map((_, i) => ({ start: i * durationMs, length: durationMs }));
  const length = durationMs * TRANSITION.move;
  const stagger = durationMs * TRANSITION.stagger;
  const exits = steps.filter((s) => s.kind === "exit").length;
  const entries = exits ? (exits - 1) * stagger + length : 0;
  return steps.map((s, i) => ({ start: s.kind === "exit" ? i * stagger : entries + (i - exits) * stagger, length }));
}

export const totalMs = (state: AnimState): number =>
  spans(state).reduce((end, s) => Math.max(end, s.start + s.length), 0);

/** How many steps have started, for "step n of m". */
export const stepNumber = (state: AnimState): number => spans(state).filter((s) => state.timeMs > s.start).length;

const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The assembly timeline of `sequence`, with the playhead at the end (everything mounted). */
function settled(sequence: SequenceEntry[], durationMs: number): AnimState {
  return {
    phase: "idle",
    current: sequence,
    steps: sequence.map((entry) => ({ kind: "enter", entry, from: 0 })),
    timeMs: sequence.length * durationMs,
    rate: 1,
    stopAtMs: null,
    pending: null,
    durationMs,
  };
}

export function initAnim(sequence: SequenceEntry[], durationMs = 800): AnimState {
  return settled(sequence, durationMs);
}

/**
 * Every part that exists on screen or in the current timeline.
 * Renderer: take appearance from the committed build only while the pose's part is still in it, so
 * that a dial on its way out keeps its own look.
 */
export function poses(state: AnimState): Pose[] {
  const stepIndex = new Map(state.steps.map((step, i) => [partKey(step.entry), i]));
  const times = spans(state);
  const pose = (entry: SequenceEntry): Pose => {
    const key = partKey(entry);
    const i = stepIndex.get(key);
    if (i === undefined) return { key, entry, presence: 1, moving: null };
    const { kind, from } = state.steps[i]!;
    const progress = clamp((state.timeMs - times[i]!.start) / times[i]!.length, 0, 1);
    const presence = from + ((kind === "enter" ? 1 : 0) - from) * ease(progress);
    return { key, entry, presence, moving: progress > 0 && progress < 1 ? kind : null };
  };
  const leaving = state.steps.filter((s) => s.kind === "exit").map((s) => pose(s.entry));
  return [...state.current.map(pose), ...leaving];
}

/** Animates from what is visible right now to `sequence`, so nothing ever pops in or out. */
function begin(state: AnimState, sequence: SequenceEntry[]): AnimState {
  const unchanged =
    sequence.length === state.current.length &&
    sequence.every((e, i) => partKey(e) === partKey(state.current[i]!));
  if (unchanged) {
    // Only options changed: keep the playhead where it is.
    const byKey = new Map(sequence.map((e) => [partKey(e), e]));
    const steps = state.steps.map((s) => ({ ...s, entry: byKey.get(partKey(s.entry)) ?? s.entry }));
    return { ...state, current: sequence, steps };
  }

  const shown = poses(state).filter((p) => p.presence > 0);
  const presence = new Map(shown.map((p) => [p.key, p.presence]));
  const staying = new Set(sequence.map(partKey));
  // A part caught half-way that stays is treated as absent, so it gets an enter step.
  const before = shown.filter((p) => p.presence === 1 || !staying.has(p.key)).map((p) => p.entry);
  const steps = diffSequences(before, sequence).map((change) => ({
    ...change,
    from: presence.get(partKey(change.entry)) ?? 0,
  }));

  if (steps.length === 0) return settled(sequence, state.durationMs);
  return { ...state, phase: "transition", current: sequence, steps, timeMs: 0, rate: 1, stopAtMs: null };
}

function tick(state: AnimState, dtMs: number): AnimState {
  if (state.phase !== "playing" && state.phase !== "transition") return state;
  const total = totalMs(state);
  const limit = state.stopAtMs ?? (state.rate === 1 ? total : 0);
  const moved = state.timeMs + dtMs * state.rate;
  const reached = state.rate === 1 ? moved >= limit : moved <= limit;
  if (!reached) return { ...state, timeMs: moved };
  if (state.phase === "transition") {
    const done = settled(state.current, state.durationMs);
    return state.pending ? begin(done, state.pending) : done;
  }
  return { ...state, timeMs: limit, phase: limit === total ? "idle" : "paused", rate: 1, stopAtMs: null };
}

export function animReducer(state: AnimState, event: AnimEvent): AnimState {
  if (event.type === "BUILD_CHANGED") {
    return state.phase === "transition"
      ? { ...state, pending: event.sequence }
      : begin(state, event.sequence);
  }
  if (event.type === "TICK") return tick(state, event.dtMs);
  // Playback controls never interrupt a swap half-way.
  if (state.phase === "transition") return state;

  const total = totalMs(state);
  const d = state.durationMs;
  const playing = { ...state, phase: "playing" as const, stopAtMs: null, rate: 1 as const };

  switch (event.type) {
    case "PLAY":
      return total === 0 ? state : { ...playing, timeMs: state.timeMs >= total ? 0 : state.timeMs };
    case "PAUSE":
      return state.phase === "playing" ? { ...state, phase: "paused", stopAtMs: null, rate: 1 } : state;
    case "REPLAY":
      return total === 0 ? state : { ...playing, timeMs: 0 };
    case "STEP_FWD": {
      const from = state.rate === 1 && state.stopAtMs !== null ? state.stopAtMs : state.timeMs;
      if (from >= total) return state;
      return { ...playing, stopAtMs: Math.min(total, (Math.floor(from / d) + 1) * d) };
    }
    case "STEP_BACK": {
      const from = state.rate === -1 && state.stopAtMs !== null ? state.stopAtMs : state.timeMs;
      if (from <= 0) return state;
      return { ...playing, rate: -1, stopAtMs: Math.max(0, (Math.ceil(from / d) - 1) * d) };
    }
    case "SEEK": {
      const timeMs = clamp(event.timeMs, 0, total);
      return { ...state, timeMs, phase: timeMs === total ? "idle" : "paused", rate: 1, stopAtMs: null };
    }
  }
}
