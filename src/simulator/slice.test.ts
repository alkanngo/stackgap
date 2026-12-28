import { configureStore, Tuple } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";
import { SKILLS_BY_SLUG } from "../lib/skills/taxonomy";
import { random } from "../lib/match/fixtures";
import {
  selectCanRedo,
  selectCanUndo,
  selectHasSkill,
  selectSkillSet,
  selectSkillsWithPreview,
} from "./selectors";
import {
  EXAMPLE_SKILLS,
  HISTORY_LIMIT,
  initialState,
  simulatorActions as a,
  simulatorReducer,
} from "./slice";
import { createSimulatorStore } from "./store";

const make = (example: string[] = ["a", "b"]) => {
  const store = createSimulatorStore({ exampleSkills: example });
  return { store, state: () => store.getState().simulator, run: store.dispatch };
};

/** The same reducer and preloaded state as the app's store, without middleware. */
const makeUnchecked = (example: string[] = ["a", "b"]) => {
  const store = configureStore({
    reducer: { simulator: simulatorReducer },
    preloadedState: { simulator: initialState(example) },
    middleware: () => new Tuple(),
  });
  return { state: () => store.getState().simulator, run: store.dispatch };
};

describe("simulator slice", () => {
  it("starts with an example of real skills, flagged", () => {
    const { simulator } = createSimulatorStore().getState();
    expect(simulator).toMatchObject({ skills: EXAMPLE_SKILLS, isExample: true, hydrated: false });
    for (const slug of EXAMPLE_SKILLS) expect(SKILLS_BY_SLUG.has(slug)).toBe(true);
  });

  it("adds, removes and toggles, keeping order, and the example stays one", () => {
    const { run, state } = make();
    run(a.add("c"));
    run(a.toggle("a"));
    run(a.toggle("d"));
    run(a.remove("b"));
    expect(state().skills).toEqual(["c", "d"]);
    expect(state().isExample).toBe(true);
  });

  it("records nothing when nothing changes", () => {
    const { run, state, store } = make();
    run(a.add("a"));
    run(a.remove("zzz"));
    run(a.setAll(["a", "b", "a"]));
    run(a.reset());
    run(a.undo());
    run(a.redo());
    expect(state().past).toHaveLength(0);
    expect(state().isExample).toBe(true);
    expect(selectCanUndo(store.getState())).toBe(false);
  });

  it("treats a new order as a change", () => {
    const { run, state } = make();
    run(a.setAll(["b", "a"]));
    expect(state().past).toHaveLength(1);
    expect(state().isExample).toBe(false);
  });

  it("is the visitor's own once they say so, undoably", () => {
    const { run, state } = make();
    run(a.addAll(["c", "a", "d"]));
    expect(state()).toMatchObject({ skills: ["a", "b", "c", "d"], isExample: true });
    run(a.keep());
    expect(state()).toMatchObject({ skills: ["a", "b", "c", "d"], isExample: false });
    run(a.keep());
    expect(state().past).toHaveLength(2);
    run(a.undo());
    expect(state().isExample).toBe(true);
  });

  it("stops being the example when emptied one skill at a time", () => {
    const { run, state } = make();
    run(a.remove("a"));
    run(a.toggle("b"));
    expect(state()).toMatchObject({ skills: [], isExample: false });
    run(a.add("c"));
    expect(state().isExample).toBe(false);
  });

  it("can empty the stack and undo that", () => {
    const { run, state } = make();
    run(a.setAll([]));
    expect(state()).toMatchObject({ skills: [], isExample: false });
    run(a.undo());
    expect(state()).toMatchObject({ skills: ["a", "b"], isExample: true });
    run(a.redo());
    expect(state().skills).toEqual([]);
  });

  it("resets to the example, undoably", () => {
    const { run, state } = make();
    run(a.add("c"));
    run(a.reset());
    expect(state()).toMatchObject({ skills: ["a", "b"], isExample: true });
    run(a.undo());
    expect(state()).toMatchObject({ skills: ["a", "b", "c"], isExample: true });
  });

  it("clears redo on a new change but not on a no-op", () => {
    const { run, state, store } = make();
    run(a.add("c"));
    run(a.undo());
    run(a.add("a"));
    expect(selectCanRedo(store.getState())).toBe(true);
    run(a.add("d"));
    expect(selectCanRedo(store.getState())).toBe(false);
    run(a.redo());
    expect(state().skills).toEqual(["a", "b", "d"]);
  });

  it("keeps at most 100 undo steps, dropping the oldest", () => {
    const { run, state } = make([]);
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) run(a.add(`s${i}`));
    expect(state().past).toHaveLength(HISTORY_LIMIT);
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) run(a.undo());
    expect(state().skills).toEqual(["s0", "s1", "s2", "s3", "s4"]);
    expect(state().future).toHaveLength(HISTORY_LIMIT);
  });

  it("matches a plain model over random action sequences", () => {
    for (let seed = 0; seed < 100; seed++) {
      const next = random(seed);
      // The app's store runs RTK's development checks on every dispatch, over the
      // whole history. A few seeds go through it; the rest skip the checks.
      const { run, state } = seed < 3 ? make() : makeUnchecked();
      let past: string[] = [];
      let future: string[] = [];
      let now = "a,b|true";
      for (let step = 0; step < 300; step++) {
        const roll = next();
        const slug = "abcd"[Math.floor(next() * 4)]!;
        if (roll < 0.2) {
          run(a.undo());
          const previous = past.pop();
          if (previous !== undefined) {
            future.push(now);
            now = previous;
          }
        } else if (roll < 0.35) {
          run(a.redo());
          const later = future.pop();
          if (later !== undefined) {
            past.push(now);
            now = later;
          }
        } else {
          const skills = now.split("|")[0]!.split(",").filter(Boolean);
          let after = "a,b|true";
          if (roll < 0.42) {
            run(a.reset());
          } else {
            run(a.toggle(slug));
            const toggled = skills.includes(slug)
              ? skills.filter((s) => s !== slug)
              : [...skills, slug];
            const flag = now.split("|")[1] === "true" && toggled.length > 0;
            after = `${toggled.join(",")}|${flag}`;
          }
          if (after !== now) {
            past = [...past, now].slice(-HISTORY_LIMIT);
            future = [];
            now = after;
          }
        }
        // Every step is compared; expect only on a mismatch, as 30,000 calls are slow.
        const actual = `${state().skills.join(",")}|${state().isExample}`;
        if (actual !== now) expect(actual, `seed ${seed}, step ${step}`).toBe(now);
      }
      expect(state().past).toHaveLength(past.length);
      expect(state().future).toHaveLength(future.length);
    }
    // 30,000 reducer calls over a history of up to 100 entries: about 1 s alone, all CPU,
    // and over 20 s on a machine running several times more processes than it has cores.
  }, 120_000);

  it("previews without touching the stack or history, until the stack changes", () => {
    const { run, state, store } = make();
    run(a.preview("c"));
    expect(selectSkillsWithPreview(store.getState())).toEqual(["a", "b", "c"]);
    expect(state().skills).toEqual(["a", "b"]);
    expect(state().past).toHaveLength(0);
    run(a.add("c"));
    expect(state().preview).toBeNull();
  });

  it("memoises derived values", () => {
    const { run, store } = make();
    const set = selectSkillSet(store.getState());
    const preview = selectSkillsWithPreview(store.getState());
    run(a.add("a"));
    expect(selectSkillSet(store.getState())).toBe(set);
    expect(selectSkillsWithPreview(store.getState())).toBe(preview);
    expect(selectHasSkill(store.getState(), "a")).toBe(true);
    run(a.add("c"));
    expect(selectSkillSet(store.getState())).not.toBe(set);
  });
});
