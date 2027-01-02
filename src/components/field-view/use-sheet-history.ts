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

/**
 * Back on the step under the sheet: from now a Back to it from another page restores the scroll.
 * For a task after popstate, as the browser reads the mode once the event has been dispatched.
 */
const restores = () => {
  window.history.scrollRestoration = "auto";
  // Chromium notes a step's place when the page scrolls, and this step's note is from the opening:
  // there and back in one task, with nothing drawn between, has it note where the page stands
  const { scrollX: x, scrollY: y } = window;
  window.scrollTo({ left: x, top: y > 0 ? y - 1 : 1, behavior: "instant" });
  window.scrollTo({ left: x, top: y, behavior: "instant" });
};

/** Takes the sheet's step out of history, once however often it is asked. */
function leave() {
  if (leaving) return;
  leaving = true;
  window.addEventListener("popstate", left, { once: true });
  window.history.back();
}

/**
 * A sheet is a step in the browser's history, so that Back closes it instead of leaving the page.
 * Returns how to close it from the page, which takes that step back out again; the sheet goes when
 * the step has gone, never before. The focus returns to what opened it.
 *
 * A link in the sheet that takes the sheet's place in history (`data-replace`) is followed with
 * `follow` once the sheet's step is gone, so that the step under it is left as any page is.
 */
export function useSheetHistory(open: boolean, close: () => void, follow?: (href: string) => void) {
  const latest = useRef(close);
  const opener = useRef<HTMLElement | null>(null);
  const onFollow = useRef(follow);
  useEffect(() => {
    latest.current = close;
    onFollow.current = follow;
  }, [close, follow]);

  // read before the sheet takes the focus, which it does in an effect of its own
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Next's history patch copies its own state into the new entry.
    if (!isSheet()) {
      // Closing leaves the page where the visitor has it. Left to itself the browser scrolls back
      // to where the sheet was opened, at some moment after the step has gone. The mode is kept
      // with each step: the one under the sheet restores nothing while the sheet's is over it, and
      // the sheet's own restores, for a Back to it from another page
      window.history.scrollRestoration = "manual";
      window.history.pushState({ sheet: true }, "");
      window.history.scrollRestoration = "auto";
    }
    const back = () => {
      if (isSheet()) return;
      window.setTimeout(restores);
      latest.current();
      // after the sheet has gone from the page
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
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
      // a box of skills with its list open or words in it takes its own Escape
      const box = event.target as HTMLInputElement;
      const own =
        box.getAttribute?.("role") === "combobox" &&
        (box.getAttribute("aria-expanded") === "true" || box.value !== "");
      if (event.key === "Escape" && !own && isSheet() && document.querySelector("dialog[open]"))
        hold(event);
    };
    // Closing asked for without a key, such as a phone's back gesture where it is not a Back.
    const cancel = (event: Event) => {
      if (event.target instanceof HTMLDialogElement && isSheet()) hold(event);
    };
    const out = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a[data-replace]");
      // with a key held it opens elsewhere, and replaces nothing
      const elsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (!link || !onFollow.current || elsewhere || event.button !== 0 || !isSheet()) return;
      event.preventDefault();
      const href = link.getAttribute("href")!;
      const go = onFollow.current;
      // after the task that sets the mode
      window.addEventListener("popstate", () => window.setTimeout(() => go(href)), { once: true });
      leave();
    };
    window.addEventListener("click", out, true);
    window.addEventListener("popstate", back);
    window.addEventListener("cancel", cancel, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("click", out, true);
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
