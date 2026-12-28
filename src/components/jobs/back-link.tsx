"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/** Set when an ad is opened from the list, so that going back keeps the place in it. */
let cameFromList = false;
export const openedFromList = () => {
  cameFromList = true;
};

export function BackLink() {
  const router = useRouter();
  return (
    <Link
      href="/jobs"
      onClick={(e) => {
        if (!cameFromList || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        cameFromList = false;
        router.back();
      }}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink"
    >
      <span aria-hidden="true">←</span> Jobs
    </Link>
  );
}
