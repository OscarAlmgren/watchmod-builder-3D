/** The only mutable state in the app. UI and renderer talk to the model through this. */
import { animReducer, initAnim, type AnimEvent, type AnimState } from "./animation";
import * as ops from "./build";
import type { Catalog } from "./catalog";
import { isHexColour, validateCustomisation } from "./customisation";
import { commit, initHistory, redo, undo, type History } from "./history";
import { buildTree, findNode } from "./tree";
import type { Build, Customisation, PartOptions, Violation } from "./types";

export interface State {
  history: History<Build>;
  anim: AnimState;
  /** Tree node id. */
  selection: string | null;
}

export type Listener = (state: State, previous: State) => void;

export function createStore(catalog: Catalog, initial: Build = ops.emptyBuild(), durationMs?: number) {
  let state: State = {
    history: initHistory(initial),
    anim: initAnim(initial.sequence, durationMs ?? catalog.rules.defaultDurationMs),
    selection: null,
  };
  const listeners = new Set<Listener>();
  let lastCoalesce: string | null = null;

  const set = (next: Partial<State>) => {
    const previous = state;
    state = { ...state, ...next };
    for (const listener of listeners) listener(state, previous);
  };

  /** Publishes a new history, starting whatever animation the change calls for. */
  const apply = (history: History<Build>) => {
    const { present } = history;
    const anim =
      present.sequence === state.history.present.sequence
        ? state.anim
        : animReducer(state.anim, { type: "BUILD_CHANGED", sequence: present.sequence });
    const selection =
      state.selection && findNode(buildTree(present, catalog), state.selection) ? state.selection : null;
    set({ history, anim, selection });
  };

  const change = (next: Build, coalesce: string | null = null) => {
    if (next === state.history.present) return;
    const replace = coalesce !== null && coalesce === lastCoalesce;
    lastCoalesce = coalesce;
    apply(commit(state.history, next, replace));
  };

  const travel = (move: typeof undo<Build>) => {
    lastCoalesce = null;
    const history = move(state.history);
    if (history !== state.history) apply(history);
  };

  const build = () => state.history.present;

  const dialRadius = (b: Build): number | undefined => {
    const dial = b.sequence.find((e) => e.slot === "dial");
    const diameter = dial && catalog.parts.get(dial.partId)?.dimensions.diameterMm;
    return diameter === undefined ? undefined : diameter / 2;
  };

  return {
    getState: () => state,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    place(partId: string): Violation[] {
      const result = ops.placePart(build(), catalog, partId);
      if (!result.ok) return result.violations;
      change(result.build);
      return [];
    },
    remove: (uid: string) => change(ops.removePart(build(), uid)),
    reorder: (uid: string, toIndex: number) => change(ops.reorderPart(build(), uid, toIndex)),
    clear: () => change(ops.clearBuild(build())),
    /** Loading a template, resetting to it and importing JSON are all this; all are undoable. */
    load: (next: Build) => change(structuredClone(next)),

    setOptions(uid: string, options: PartOptions, coalesce?: string): Violation[] {
      const bad = Object.values(options).find((v) => typeof v === "string" && !isHexColour(v));
      if (bad) return [{ code: "badColour", severity: "error", params: { value: bad } }];
      change(ops.setPartOptions(build(), uid, options), coalesce);
      return [];
    },

    /** Refuses changes that would introduce a new validation error, and returns those errors. */
    customise(update: (c: Customisation) => Customisation, coalesce?: string): Violation[] {
      const current = build();
      const customisation = update(current.customisation);
      const radius = dialRadius(current);
      const key = (v: Violation) => `${v.code}:${v.targetId}:${v.params.field}`;
      const existing = new Set(validateCustomisation(current.customisation, radius).map(key));
      const introduced = validateCustomisation(customisation, radius).filter((v) => !existing.has(key(v)));
      if (introduced.length) return introduced;
      change({ ...current, customisation }, coalesce);
      return [];
    },

    undo: () => travel(undo),
    redo: () => travel(redo),
    select: (nodeId: string | null) => set({ selection: nodeId }),
    animate(event: Exclude<AnimEvent, { type: "BUILD_CHANGED" }>) {
      const anim = animReducer(state.anim, event);
      if (anim !== state.anim) set({ anim });
    },
  };
}

export type Store = ReturnType<typeof createStore>;
