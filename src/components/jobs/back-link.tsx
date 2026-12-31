"use client";

import Link from "next/link";
import { RegionLink } from "@/components/region-link";
import { useRouter } from "next/navigation";
import { useListBehind } from "./place";

export function BackLink() {
  const router = useRouter();
  const { href, leave } = useListBehind();
  // With no list behind, the way back is to the jobs of this address's region.
  const To = href === "/jobs" ? RegionLink : Link;
  return (
    <To
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || !leave()) return;
        e.preventDefault();
        router.back();
      }}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink"
    >
      <span aria-hidden="true">←</span> Jobs
    </To>
  );
}
