"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const isSheet = () => (window.history.state as { sheet?: boolean } | null)?.sheet === true;

/**
 * A sheet is a step in the browser's history, so that Back closes it instead of leaving the page.
 * Returns how to close it from the page, which takes that step back out again. The focus returns
 * to what opened it.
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
    if (!isSheet()) window.history.pushState({ sheet: true }, "");
    const back = () => {
      if (isSheet()) return;
      latest.current();
      // after the sheet has gone from the page
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [open]);

  return useCallback(() => {
    if (isSheet()) window.history.back();
    else latest.current();
  }, []);
}
