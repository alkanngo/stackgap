"use client";

import { useSyncExternalStore } from "react";
import type { Tally } from "@/field/renderer";
import type { FieldModel } from "@/field/model";

/**
 * What the crossing dots add up to, for the few numbers that move with them: only those are drawn
 * again on each frame, not the page.
 */
export function createTallies() {
  let latest: { of: FieldModel; tally: Tally } | null = null;
  const watching = new Set<() => void>();
  return {
    set(of: FieldModel, tally: Tally) {
      latest = { of, tally };
      watching.forEach((changed) => changed());
    },
    get: () => latest,
    subscribe(changed: () => void) {
      watching.add(changed);
      return () => watching.delete(changed);
    },
  };
}

/**
 * Renders `children` with the number that `pick` takes from the dots on their way to `of`, or null
 * when none are: before they set out, and once they have landed.
 */
export function Live({
  tallies,
  of,
  landed,
  pick,
  children,
}: {
  tallies: ReturnType<typeof createTallies>;
  of: FieldModel | null | undefined;
  landed: boolean;
  pick: (tally: Tally) => number;
  children: (value: number | null) => React.ReactNode;
}) {
  const value = useSyncExternalStore(
    tallies.subscribe,
    () => {
      const at = tallies.get();
      return at && !landed && at.of === of ? pick(at.tally) : null;
    },
    () => null,
  );
  return children(value);
}
