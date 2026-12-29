import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSheetHistory } from "./use-sheet-history";

const sheet = () => (window.history.state as { sheet?: boolean } | null)?.sheet === true;

function opened() {
  const close = vi.fn();
  const hook = renderHook(({ open }) => useSheetHistory(open, close), {
    initialProps: { open: true },
  });
  return { close, leave: hook.result.current, hook };
}

/** As a browser does on Escape: a cancel event that does not bubble. */
function escape() {
  const dialog = document.body.appendChild(document.createElement("dialog"));
  const event = new Event("cancel", { cancelable: true });
  dialog.dispatchEvent(event);
  dialog.remove();
  return event;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useSheetHistory", () => {
  it("closes only once the step has left history", async () => {
    const { close, leave } = opened();
    expect(sheet()).toBe(true);
    act(leave);
    expect(close).not.toHaveBeenCalled();
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(sheet()).toBe(false);
  });

  it("takes one step back, however often it is asked before the step is gone", async () => {
    const back = vi.spyOn(window.history, "back");
    const { close, leave } = opened();
    act(() => {
      leave();
      leave();
      escape();
    });
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(close).toHaveBeenCalled());
  });

  it("holds a dialog open on Escape until its step is gone", async () => {
    const { close } = opened();
    let held = false;
    act(() => {
      held = escape().defaultPrevented;
    });
    expect(held).toBe(true);
    expect(close).not.toHaveBeenCalled();
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(sheet()).toBe(false);
  });

  it("stops Escape at the key while a dialog is open, so that no press closes it early", async () => {
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.setAttribute("open", "");
    const back = vi.spyOn(window.history, "back");
    const { close } = opened();
    const press = () => {
      const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    act(() => expect([press(), press()]).toEqual([true, true]));
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(close).toHaveBeenCalled());
    dialog.remove();
  });

  it("lets other dialogs be, once it is closed", () => {
    const { hook } = opened();
    hook.rerender({ open: false });
    expect(escape().defaultPrevented).toBe(false);
    window.history.replaceState(null, "");
  });

  it("closes again after a sheet that left with a navigation", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const first = opened();
    act(first.leave);
    first.hook.unmount();
    act(opened().leave);
    expect(back).toHaveBeenCalledTimes(2);
  });
});
