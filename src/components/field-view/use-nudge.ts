import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Nudges in the children that are new or have changed rank (`data-key`, `data-slot`). They take
 * their places at once and slide the last step: rows of the field only up or down and matches in
 * from the right, so that no words ever cross the line. Only a new child fades in. `translate`
 * shifts no layout.
 */
export function useNudge(list: RefObject<HTMLElement | null>, ranking: string, from: string) {
  const before = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    const now = new Map<string, string>();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const child of list.current?.children ?? []) {
      const { key, slot } = (child as HTMLElement).dataset;
      now.set(key!, slot!);
      const was = before.current.get(key!);
      // not on the first appearance of the list itself
      if (!still && before.current.size > 0 && was !== slot) {
        child.animate?.(
          [
            { translate: from, ...(was === undefined && { opacity: 0 }) },
            { translate: "0 0", ...(was === undefined && { opacity: 1 }) },
          ],
          { duration: 280, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
        );
      }
    }
    before.current = now;
  }, [list, ranking, from]);
}
