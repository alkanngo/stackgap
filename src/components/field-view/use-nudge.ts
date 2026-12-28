import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Nudges in the children that are new or have changed rank (`data-key`, `data-slot`). They take
 * their places at once and slide the last step from the side: nothing passes through anything,
 * nothing fades, and `translate` shifts no layout.
 */
export function useNudge(list: RefObject<HTMLElement | null>, ranking: string) {
  const before = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    const now = new Map<string, string>();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const child of list.current?.children ?? []) {
      const { key, slot } = (child as HTMLElement).dataset;
      now.set(key!, slot!);
      // not on the first appearance of the list itself
      if (!still && before.current.size > 0 && before.current.get(key!) !== slot) {
        child.animate?.([{ translate: "-1rem 0" }, { translate: "0 0" }], {
          duration: 280,
          easing: "cubic-bezier(0.2, 0.75, 0.25, 1)",
        });
      }
    }
    before.current = now;
  }, [list, ranking]);
}
