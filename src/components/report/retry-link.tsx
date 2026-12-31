"use client";

import { useSyncExternalStore } from "react";
import { buttonClass } from "@/components/button";
import { browserStorage, loadStack } from "@/simulator/persistence";

const nothing = () => () => {};

/** Opens the front page with the report's skills, saying so where they would replace saved ones. */
export function RetryLink({ href, skills }: { href: string; skills: string[] }) {
  const replaces = useSyncExternalStore(
    nothing,
    () => {
      const storage = browserStorage();
      const saved = storage && loadStack(storage);
      return !!saved && [...saved.skills].sort().join() !== [...skills].sort().join();
    },
    () => false,
  );
  return (
    // a full page load: that is when the skills in the address are read
    <a href={href} className={buttonClass("outline")}>
      Try these skills now{replaces && " (replaces yours)"}
    </a>
  );
}
