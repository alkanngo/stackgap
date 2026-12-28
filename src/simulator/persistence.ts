/** Keeps the stack in localStorage and imports `?skills=a,b` links. Browser only. */
import { SKILLS_BY_SLUG } from "../lib/skills/taxonomy";
import { EXAMPLE_SKILLS, simulatorActions, type Stack } from "./slice";
import type { SimulatorStore } from "./store";

export const STORAGE_KEY = "stackgap:simulator:v1";
export const URL_PARAM = "skills";

export type StackStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type KnownSkills = { has(slug: string): boolean };

type Saved = {
  v: 1;
  skills: unknown[];
  /** The example with changes of the visitor's, not yet called their own. */
  example?: boolean;
};

/** Read by hand, as a validator would be most of what the first page loads. */
function isSaved(value: unknown): value is Saved {
  if (typeof value !== "object" || value === null) return false;
  const { v, skills, example } = value as Record<string, unknown>;
  return (
    v === 1 && Array.isArray(skills) && (example === undefined || typeof example === "boolean")
  );
}

const knownOnly = (values: readonly unknown[], known: KnownSkills) => [
  ...new Set(values.filter((v): v is string => typeof v === "string" && known.has(v))),
];

/**
 * The saved stack, or null when there is none worth restoring: missing, corrupt, from another
 * version, or made only of skills that no longer exist.
 */
export function loadStack(
  storage: StackStorage,
  known: KnownSkills = SKILLS_BY_SLUG,
): Stack | null {
  try {
    const saved: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
    if (!isSaved(saved)) return null;
    const skills = knownOnly(saved.skills, known);
    if (skills.length === 0 && saved.skills.length > 0) return null;
    return { skills, isExample: saved.example === true };
  } catch {
    return null;
  }
}

/**
 * The untouched example is not saved: a visitor who never changed it keeps getting the current one.
 */
export function saveStack(
  storage: StackStorage,
  { skills, isExample }: Stack,
  example: readonly string[] = EXAMPLE_SKILLS,
): void {
  try {
    if (isExample && skills.join() === example.join()) storage.removeItem(STORAGE_KEY);
    else {
      const saved = { v: 1, skills, ...(isExample && { example: true }) };
      storage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }
  } catch {
    // Storage full or blocked: the simulator keeps working for this visit.
  }
}

/** Known skills named by `?skills=a,b`, or null when the query names none. */
export function skillsFromSearch(
  search: string,
  known: KnownSkills = SKILLS_BY_SLUG,
): string[] | null {
  const value = new URLSearchParams(search).get(URL_PARAM);
  if (value === null) return null;
  const skills = knownOnly(
    value.split(",").map((part) => part.trim().toLowerCase()),
    known,
  );
  return skills.length > 0 ? skills : null;
}

export interface Connection {
  storage: StackStorage | null;
  /** `location.search` */
  search?: string;
  known?: KnownSkills;
  /** Called after a link was imported, to take the parameter out of the address bar. */
  onImported?: () => void;
}

/**
 * Restores the saved stack, applies a link (as a change, so undo returns to the saved stack) and
 * from then on saves every change. Returns the unsubscribe function.
 */
export function connectPersistence(
  store: SimulatorStore,
  { storage, search = "", known = SKILLS_BY_SLUG, onImported }: Connection,
): () => void {
  const first = !store.getState().simulator.hydrated;
  store.dispatch(simulatorActions.hydrate(storage ? loadStack(storage, known) : null));

  let saved = store.getState().simulator;
  const unsubscribe = store.subscribe(() => {
    const state = store.getState().simulator;
    if (state.skills === saved.skills && state.isExample === saved.isExample) return;
    saved = state;
    if (storage) saveStack(storage, state, state.example);
  });

  const linked = first ? skillsFromSearch(search, known) : null;
  if (linked) {
    store.dispatch(simulatorActions.setAll(linked));
    onImported?.();
  }
  return unsubscribe;
}

/** `window.localStorage`, or null where reading the property itself throws (blocked storage). */
export function browserStorage(): StackStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
