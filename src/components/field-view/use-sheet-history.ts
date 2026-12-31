"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const isSheet = () => (window.history.state as { sheet?: boolean } | null)?.sheet === true;

/**
 * Between `history.back()` and its popstate the sheet's step still reads as current. Shared by
 * every sheet, as they share the history.
 */
let leaving = false;
const left = () => {
  leaving = false;
};

/** Where the page stood when it was asked to close the sheet. */
let stood: number | null = null;

/** Takes the sheet's step out of history, once however often it is asked. */
function leave() {
  if (leaving) return;
  leaving = true;
  stood = window.scrollY;
  window.addEventListener("popstate", left, { once: true });
  window.history.back();
}

/**
 * A sheet is a step in the browser's history, so that Back closes it instead of leaving the page.
 * Returns how to close it from the page, which takes that step back out again; the sheet goes when
 * the step has gone, never before. The focus returns to what opened it.
 */
export function useSheetHistory(open: boolean, close: () => void) {
  const latest = useRef(close);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    latest.current = close;
  }, [close]);

  // read before the sheet takes the focus, which it does in an effect of its own
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Next's history patch copies its own state into the new entry.
    if (!isSheet()) window.history.pushState({ sheet: true }, "");
    const back = () => {
      if (isSheet()) return;
      const at = stood;
      stood = null;
      // the browser puts back where the page stood at the opening, by the next frame: the visitor's
      // place is put back over it, and only then does the sheet go
      requestAnimationFrame(() => {
        if (at !== null) window.scrollTo({ top: at, behavior: "instant" });
        latest.current();
        // after the sheet has gone from the page
        requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
      });
    };
    // A modal dialog closes itself at once, while its step is still in history: a Back or an open
    // in that gap would go wrong. So it is held open until the step is gone.
    const hold = (event: Event) => {
      event.preventDefault();
      leave();
    };
    // Escape is stopped at the key: browsers let a page refuse the `cancel` that follows only once
    // per user action, so a second press would close the dialog early.
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isSheet() && document.querySelector("dialog[open]"))
        hold(event);
    };
    // Closing asked for without a key, such as a phone's back gesture where it is not a Back.
    const cancel = (event: Event) => {
      if (event.target instanceof HTMLDialogElement && isSheet()) hold(event);
    };
    window.addEventListener("popstate", back);
    window.addEventListener("cancel", cancel, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("cancel", cancel, true);
      window.removeEventListener("keydown", key, true);
      // A sheet that goes some other way, with a navigation, takes no popstate with it.
      left();
    };
  }, [open]);

  return useCallback(() => {
    if (isSheet()) leave();
    else latest.current();
  }, []);
}
