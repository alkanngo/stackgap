"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useListBehind } from "./place";

export function BackLink() {
  const router = useRouter();
  const { href, leave } = useListBehind();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || !leave()) return;
        e.preventDefault();
        router.back();
      }}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink"
    >
      <span aria-hidden="true">←</span> Jobs
    </Link>
  );
}
