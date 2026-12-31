"use client";

import { useSyncExternalStore } from "react";
import { buttonClass } from "@/components/button";
import { browserStorage, loadStack } from "@/simulator/persistence";

const nothing = () => () => {};

/** Whether a link with these skills would replace others saved in this browser. */
function useReplacesSaved(skills: string[]): boolean {
  return useSyncExternalStore(
    nothing,
    () => {
      const storage = browserStorage();
      const saved = storage && loadStack(storage);
      return !!saved && [...saved.skills].sort().join() !== [...skills].sort().join();
    },
    () => false,
  );
}

/** Opens the front page with the report's skills, saying so where they would replace saved ones. */
export function RetryLink({ href, skills }: { href: string; skills: string[] }) {
  const replaces = useReplacesSaved(skills);
  return (
    // a full page load: that is when the skills in the address are read
    <a href={href} className={buttonClass("outline")}>
      Try these skills now{replaces && " (replaces yours)"}
    </a>
  );
}

/** The same warning for the report's next steps, whose links open with its skills and more. */
export function ReplacesNote({ skills }: { skills: string[] }) {
  return useReplacesSaved(skills) ? " Opening one replaces your saved skills." : null;
}
