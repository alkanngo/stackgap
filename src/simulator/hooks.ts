"use client";

import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { modalOpen } from "./modal-open";
import { simulatorActions } from "./slice";
import type { AppDispatch, RootState } from "./store";

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();

/** Inputs that hold no text, so they have no undo of their own. */
const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function editsText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  // `closest` covers elements nested in an editable host; jsdom lacks `isContentEditable`.
  return target.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

function historyCommand(event: KeyboardEvent): "undo" | "redo" | null {
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  // Cmd+Y belongs to the browser on macOS.
  if (key === "y" && event.ctrlKey && !event.shiftKey) return "redo";
  return null;
}

/** Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl+Y redo. Text fields keep their own undo. */
export function useUndoRedoShortcuts() {
  const dispatch = useAppDispatch();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = historyCommand(event);
      // behind a modal dialog nothing may change unseen
      if (!command || event.defaultPrevented || editsText(event.target) || modalOpen()) return;
      event.preventDefault();
      dispatch(simulatorActions[command]());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch]);
}
