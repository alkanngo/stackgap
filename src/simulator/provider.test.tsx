import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EXAMPLE_SKILLS,
  STORAGE_KEY,
  SimulatorProvider,
  selectIsExample,
  selectSkills,
  simulatorActions,
  useAppDispatch,
  useAppSelector,
  useUndoRedoShortcuts,
} from "./index";

function Probe() {
  useUndoRedoShortcuts();
  const dispatch = useAppDispatch();
  const skills = useAppSelector(selectSkills);
  const isExample = useAppSelector(selectIsExample);
  return (
    <>
      <output>{`${skills.join(",")}${isExample ? " (example)" : ""}`}</output>
      <button onClick={() => dispatch(simulatorActions.add("rust"))}>add</button>
      <input aria-label="search" type="search" />
      <input aria-label="tick" type="checkbox" />
      <textarea aria-label="note" />
      <select aria-label="pick" />
      <div contentEditable suppressContentEditableWarning>
        <span>editable</span>
      </div>
    </>
  );
}

const app = (
  <StrictMode>
    <SimulatorProvider>
      <Probe />
    </SimulatorProvider>
  </StrictMode>
);
const shown = () => screen.getByRole("status").textContent;
const example = `${EXAMPLE_SKILLS.join(",")} (example)`;
// an added skill leaves it the example, until the visitor calls it their own
const added = `${EXAMPLE_SKILLS.join(",")},rust (example)`;
const press = (init: KeyboardEventInit, target: Element = document.body) =>
  fireEvent.keyDown(target, init);

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(cleanup);

describe("SimulatorProvider", () => {
  it("renders the example on the server even when a stack is saved", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, skills: ["go"] }));
    expect(renderToString(app)).toContain(example);
  });

  it("restores the saved stack after mounting", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, skills: ["go"] }));
    render(app);
    expect(shown()).toBe("go");
  });

  it("imports a link once and removes it from the address", () => {
    window.history.replaceState(null, "", "/?skills=go,rust&q=1");
    render(app);
    expect(shown()).toBe("go,rust");
    expect(window.location.search).toBe("?q=1");
  });
});

describe("undo and redo shortcuts", () => {
  const start = () => {
    render(app);
    act(() => screen.getByRole("button", { name: "add" }).click());
    expect(shown()).toBe(added);
  };

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
  ])("%s+Z undoes and Shift redoes", (_, modifier) => {
    start();
    expect(press({ key: "z", ...modifier })).toBe(false); // default prevented
    expect(shown()).toBe(example);
    press({ key: "Z", shiftKey: true, ...modifier });
    expect(shown()).toBe(added);
  });

  it("Ctrl+Y redoes, Cmd+Y is left to the browser", () => {
    start();
    press({ key: "z", ctrlKey: true });
    expect(press({ key: "y", metaKey: true })).toBe(true);
    expect(shown()).toBe(example);
    press({ key: "y", ctrlKey: true });
    expect(shown()).toBe(added);
  });

  it("ignores other keys", () => {
    start();
    press({ key: "z" });
    press({ key: "z", ctrlKey: true, altKey: true });
    press({ key: "a", ctrlKey: true });
    expect(shown()).toBe(added);
  });

  it("leaves text fields their own undo", () => {
    start();
    const fields = [
      screen.getByLabelText("search"),
      screen.getByLabelText("note"),
      screen.getByLabelText("pick"),
      screen.getByText("editable"),
    ];
    for (const field of fields) {
      expect(press({ key: "z", ctrlKey: true }, field)).toBe(true);
    }
    expect(shown()).toBe(added);
    press({ key: "z", ctrlKey: true }, screen.getByLabelText("tick"));
    expect(shown()).toBe(example);
  });

  it("stops listening when unmounted", () => {
    start();
    cleanup();
    expect(press({ key: "z", ctrlKey: true })).toBe(true);
  });
});
