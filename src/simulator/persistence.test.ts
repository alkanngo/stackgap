import { describe, expect, it, vi } from "vitest";
import {
  STORAGE_KEY,
  connectPersistence,
  loadStack,
  saveStack,
  skillsFromSearch,
  type StackStorage,
} from "./persistence";
import { simulatorActions as a } from "./slice";
import { createSimulatorStore } from "./store";

function memory(initial?: string): StackStorage & { value: () => string | null } {
  let value = initial ?? null;
  return {
    value: () => value,
    getItem: () => value,
    setItem: (_, next) => void (value = next),
    removeItem: () => void (value = null),
  };
}

const saved = (skills: unknown) => JSON.stringify({ v: 1, skills });
const make = () => createSimulatorStore({ exampleSkills: ["sql"] });

describe("loading", () => {
  it.each([
    ["nothing", undefined],
    ["not JSON", "{oops"],
    ["a bare number", "5"],
    ["null", "null"],
    ["another version", JSON.stringify({ v: 2, skills: ["sql"] })],
    ["skills that are not a list", saved("sql")],
    ["only unknown skills", saved(["no-such-skill", 7])],
  ])("ignores %s", (_, value) => {
    expect(loadStack(memory(value))).toBeNull();
  });

  it("keeps known skills once each and drops the rest", () => {
    expect(loadStack(memory(saved(["react", "gone", null, "sql", "react"])))).toEqual({
      skills: ["react", "sql"],
      isExample: false,
    });
  });

  it("restores a deliberately empty stack", () => {
    expect(loadStack(memory(saved([])))).toEqual({ skills: [], isExample: false });
  });

  it("remembers that a changed example is still one", () => {
    const storage = memory();
    saveStack(storage, { skills: ["sql", "react"], isExample: true }, ["sql"]);
    expect(loadStack(storage)).toEqual({ skills: ["sql", "react"], isExample: true });
  });

  it("survives storage that throws", () => {
    const broken: StackStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadStack(broken)).toBeNull();
    expect(() => saveStack(broken, { skills: ["sql"], isExample: false })).not.toThrow();
    expect(() => saveStack(broken, { skills: ["sql"], isExample: true })).not.toThrow();
  });
});

describe("links", () => {
  it("reads known skills from ?skills=", () => {
    expect(skillsFromSearch("?skills=react,%20SQL,nope,react")).toEqual(["react", "sql"]);
    expect(skillsFromSearch("?skills=nope")).toBeNull();
    expect(skillsFromSearch("?skills=")).toBeNull();
    expect(skillsFromSearch("?q=react")).toBeNull();
  });
});

describe("connected store", () => {
  it("leaves the example unsaved until the user changes it", () => {
    const store = make();
    const storage = memory();
    connectPersistence(store, { storage });
    expect(store.getState().simulator).toMatchObject({ hydrated: true, isExample: true });
    store.dispatch(a.preview("react"));
    expect(storage.value()).toBeNull();
    store.dispatch(a.add("react"));
    const changed = JSON.stringify({ v: 1, skills: ["sql", "react"], example: true });
    expect(storage.value()).toBe(changed);
    store.dispatch(a.reset());
    expect(storage.value()).toBeNull();
    store.dispatch(a.undo());
    expect(storage.value()).toBe(changed);
    store.dispatch(a.keep());
    expect(storage.value()).toBe(saved(["sql", "react"]));
  });

  it("restores without creating history or overwriting", () => {
    const store = make();
    const storage = memory(saved(["python"]));
    const write = vi.spyOn(storage, "setItem");
    connectPersistence(store, { storage });
    expect(store.getState().simulator).toMatchObject({
      skills: ["python"],
      isExample: false,
      past: [],
    });
    expect(write).not.toHaveBeenCalled();
  });

  it("does not let the saved stack overwrite an earlier change", () => {
    const store = make();
    store.dispatch(a.add("java"));
    connectPersistence(store, { storage: memory(saved(["python"])) });
    expect(store.getState().simulator.skills).toEqual(["sql", "java"]);
  });

  it("imports a link over the saved stack, saves it, and can undo it", () => {
    const store = make();
    const storage = memory(saved(["python"]));
    const onImported = vi.fn();
    const connection = { storage, search: "?skills=react,sql", onImported };
    const stop = connectPersistence(store, connection);
    expect(store.getState().simulator.skills).toEqual(["react", "sql"]);
    expect(storage.value()).toBe(saved(["react", "sql"]));
    expect(onImported).toHaveBeenCalledOnce();

    // React StrictMode connects twice; the link must not be applied again.
    stop();
    store.dispatch(a.add("java"));
    connectPersistence(store, connection);
    expect(store.getState().simulator.skills).toEqual(["react", "sql", "java"]);
    store.dispatch(a.undo());
    store.dispatch(a.undo());
    expect(store.getState().simulator.skills).toEqual(["python"]);
    expect(storage.value()).toBe(saved(["python"]));
  });

  it("works without storage", () => {
    const store = make();
    connectPersistence(store, { storage: null, search: "?skills=react" });
    expect(store.getState().simulator.skills).toEqual(["react"]);
  });

  it("uses one versioned key", () => {
    expect(STORAGE_KEY).toBe("stackgap:simulator:v1");
  });
});
