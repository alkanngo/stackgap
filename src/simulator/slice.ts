/**
 * The simulator's whole state: the user's skills, the skill being previewed and the undo history.
 * No server data belongs here (that is TanStack Query's).
 */
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export const HISTORY_LIMIT = 100;

/**
 * Shown to a first-time visitor, labelled as an example until they change it: a developer who
 * ships Python and Java services on Linux, with a pipeline and tests, in an agile team.
 *
 * Chosen on the data of extractor 6 among stacks of six that hang together: 31 ads were over the
 * line and the best next skill added 26. Stacks built around embedded C reach about 60, but would
 * make the first screen about embedded work. The count of ads over the line:
 *
 *   with mine(slug) as (values ('python'), ('linux'), ('java'), ('ci-cd'), ('agile'),
 *     ('test-automation')),
 *   scored as (
 *     select sum(case s.requirement when 'required' then 4 when 'preferred' then 2 else 3 end)
 *         as total,
 *       sum(case s.requirement when 'required' then 4 when 'preferred' then 2 else 3 end)
 *         filter (where s.skill_slug in (select slug from mine)) as have
 *     from ads a join ad_skills s on s.ad_id = a.id
 *     where a.closed_at is null group by a.id having count(*) >= 2)
 *   select count(*) from scored where 10 * coalesce(have, 0) >= 7 * total;
 */
export const EXAMPLE_SKILLS: readonly string[] = [
  "python",
  "linux",
  "java",
  "ci-cd",
  "agile",
  "test-automation",
];

/** One point in history. */
export interface Stack {
  /** Distinct slugs, in the order the user added them. */
  skills: string[];
  /**
   * True while the stack is the example, also with skills the visitor has added to it or taken from
   * it: the rest are still a stranger's, until the visitor says otherwise.
   */
  isExample: boolean;
}

export interface SimulatorState extends Stack {
  example: string[];
  preview: string | null;
  past: Stack[];
  future: Stack[];
  /** False until the saved stack has been read, so server and first client render agree. */
  hydrated: boolean;
}

export function initialState(example: readonly string[] = EXAMPLE_SKILLS): SimulatorState {
  return {
    example: [...example],
    skills: [...example],
    isExample: true,
    preview: null,
    past: [],
    future: [],
    hydrated: false,
  };
}

const distinct = (slugs: readonly string[]) => [...new Set(slugs)];

const sameStack = (a: Stack, b: Stack) =>
  a.isExample === b.isExample &&
  a.skills.length === b.skills.length &&
  a.skills.every((slug, i) => slug === b.skills[i]);

const current = (state: SimulatorState): Stack => ({
  skills: [...state.skills],
  isExample: state.isExample,
});

function show(state: SimulatorState, stack: Stack) {
  state.skills = [...stack.skills];
  state.isExample = stack.isExample;
  state.preview = null;
}

/** Moves to `next`, recording history. Nothing happens when nothing would change. */
function commit(state: SimulatorState, next: Stack) {
  const before = current(state);
  if (sameStack(before, next)) return;
  state.past.push(before);
  if (state.past.length > HISTORY_LIMIT) state.past.shift();
  state.future = [];
  show(state, next);
}

/**
 * A change made by the user. `isExample` says whether the stack is still the example afterwards;
 * an emptied one never is. Nothing happens when the skills stay as they were.
 */
function change(state: SimulatorState, skills: string[], isExample: boolean) {
  const unchanged =
    skills.length === state.skills.length && skills.every((slug, i) => slug === state.skills[i]);
  if (!unchanged) commit(state, { skills, isExample: isExample && skills.length > 0 });
}

const slice = createSlice({
  name: "simulator",
  initialState: () => initialState(),
  reducers: {
    toggle(state, { payload }: PayloadAction<string>) {
      change(
        state,
        state.skills.includes(payload)
          ? state.skills.filter((slug) => slug !== payload)
          : [...state.skills, payload],
        state.isExample,
      );
    },
    add(state, { payload }: PayloadAction<string>) {
      if (!state.skills.includes(payload)) {
        change(state, [...state.skills, payload], state.isExample);
      }
    },
    remove(state, { payload }: PayloadAction<string>) {
      change(
        state,
        state.skills.filter((slug) => slug !== payload),
        state.isExample,
      );
    },
    /** Several skills as one step, added to what is there. */
    addAll(state, { payload }: PayloadAction<readonly string[]>) {
      change(state, distinct([...state.skills, ...payload]), state.isExample);
    },
    /** A stack of the visitor's own in place of this one: a link, or a start from nothing. */
    setAll(state, { payload }: PayloadAction<readonly string[]>) {
      change(state, distinct(payload), false);
    },
    /** These skills are the visitor's own, as they stand. */
    keep(state) {
      commit(state, { skills: state.skills, isExample: false });
    },
    /** Back to the example stack. Undoable like any other change. */
    reset(state) {
      commit(state, { skills: state.example, isExample: true });
    },
    undo(state) {
      const previous = state.past.pop();
      if (!previous) return;
      state.future.push(current(state));
      show(state, previous);
    },
    redo(state) {
      const next = state.future.pop();
      if (!next) return;
      state.past.push(current(state));
      show(state, next);
    },
    preview(state, { payload }: PayloadAction<string | null>) {
      state.preview = payload;
    },
    /** Takes over the saved stack. It is a starting point, not a change, so no history entry. */
    hydrate(state, { payload }: PayloadAction<Stack | null>) {
      if (state.hydrated) return;
      state.hydrated = true;
      // A change made before the saved stack was read wins over it.
      if (payload && state.isExample && state.past.length === 0) show(state, payload);
    },
  },
});

export const simulatorActions = slice.actions;
export const simulatorReducer = slice.reducer;
