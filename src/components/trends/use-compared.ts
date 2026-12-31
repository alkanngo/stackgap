"use client";

/**
 * What both views do with the skills on their chart: each keeps its mark, a toggle in the table
 * says what it did and stays where it was on the screen, and a line added later is drawn in.
 */
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Notice } from "./chart-notice";
import { assignSlots, MAX_SKILLS } from "./model";

export function useCompared(
  selected: readonly string[],
  nameOf: (slug: string) => string,
  /** Writes the new choice to the address. */
  choose: (skills: string[]) => void,
) {
  // Lines that were there from the start; any other draws itself in when it arrives.
  const [still, setStill] = useState(() => new Set(selected));
  // What the last toggle did, until the chart has been seen.
  const [notice, setNotice] = useState<Notice | null>(null);
  const seen = useCallback(() => setNotice(null), []);
  const chosen = selected.join();
  // The chart stands over the table and may change its height with its skills: the toggle used
  // is kept where it was on the screen.
  const held = useRef<{ toggle: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    const hold = held.current;
    held.current = null;
    if (!hold?.toggle.isConnected) return;
    const moved = hold.toggle.getBoundingClientRect().top - hold.top;
    if (moved) window.scrollBy({ top: moved, behavior: "instant" });
  }, [chosen]);
  // Next learns of a new address once its own effects have run: a change made before that would
  // leave the address and the page apart. False for the server and while hydrating; the render
  // that makes it true comes after those effects.
  const live = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [marks, setMarks] = useState(() => ({
    chosen,
    slots: assignSlots(new Map(), selected),
  }));
  // Adjusted while rendering, as React advises for state that follows a changed input.
  if (marks.chosen !== chosen) {
    setMarks({ chosen, slots: assignSlots(marks.slots, selected) });
  }

  const add = (slug: string) => {
    if (selected.length >= MAX_SKILLS || selected.includes(slug)) return;
    if (live) choose([...selected, slug]);
  };
  const remove = (slug: string) => {
    setStill((previous) => new Set([...previous].filter((s) => s !== slug)));
    if (live) choose(selected.filter((s) => s !== slug));
  };
  const hold = (toggle: Element) => {
    held.current = { toggle, top: toggle.getBoundingClientRect().top };
  };

  return {
    slots: marks.slots,
    still,
    notice,
    seen,
    live,
    add,
    remove,
    /** From a toggle of the comparison table. */
    addFrom(slug: string, toggle: Element) {
      hold(toggle);
      add(slug);
      const full = selected.length + 1 === MAX_SKILLS;
      setNotice({ words: `${nameOf(slug)} added.${full ? " The chart is full." : ""}`, toggle });
    },
    removeFrom(slug: string, toggle: Element) {
      hold(toggle);
      remove(slug);
      setNotice({ words: `${nameOf(slug)} removed.`, toggle });
    },
  };
}
