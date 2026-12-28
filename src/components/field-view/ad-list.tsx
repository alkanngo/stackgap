"use client";

import { formatPercent } from "@/lib/format";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import type { AdLine } from "@/field/summary";
import { jobPath } from "./ad-sheet";

const PAGE = 30;

/** One ad as a link: title, company and how much of it the stack covers. */
export function AdLink({
  ad,
  fresh = false,
  replace = false,
}: {
  ad: AdLine;
  fresh?: boolean;
  /** From a sheet: its step in the history becomes the ad's. */
  replace?: boolean;
}) {
  return (
    <Link
      href={jobPath(ad.id)}
      prefetch={false}
      replace={replace}
      data-number-source="ad"
      className="group flex min-h-12 items-baseline gap-2 py-1 sm:py-1.5"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs leading-tight font-semibold wrap-anywhere group-hover:underline sm:line-clamp-1 sm:text-sm">
          {ad.title}
        </span>
        <span className="block truncate text-xs text-ink-3">
          {fresh && <strong className="mr-1 font-bold text-over">new</strong>}
          {ad.skills && ad.after === undefined && (
            <span className="sm:hidden">
              {ad.skills.matched} of {ad.skills.asked} ·{" "}
            </span>
          )}
          {ad.company}
        </span>
      </span>
      {ad.after === undefined ? (
        <span className="shrink-0 text-right text-sm leading-tight text-ink-2 max-sm:sr-only">
          {ad.percent === null ? "No score" : formatPercent(ad.percent)}
          {ad.skills && (
            <span className="block text-xs text-ink-3">
              {ad.skills.matched} of {ad.skills.asked}
            </span>
          )}
        </span>
      ) : (
        // what the match is now, and what adding the skill would make it
        <span className="shrink-0 text-sm whitespace-nowrap text-ink-2">
          {formatPercent(ad.percent!)} <span aria-hidden="true">→</span>
          <span className="sr-only">would become</span>{" "}
          <strong className="text-over">{formatPercent(ad.after)}</strong>
        </span>
      )}
    </Link>
  );
}

/** The ads of one group of dots. Mount it anew for another group. */
export function AdList({
  title,
  total,
  ad,
  onClose,
}: {
  title: string;
  total: number;
  /** The n-th ad of the group. */
  ad: (n: number) => AdLine;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(PAGE);
  return (
    <Dialog open onClose={onClose} title={title}>
      <ul className="divide-y divide-hairline">
        {Array.from({ length: Math.min(shown, total) }, (_, n) => (
          <li key={n}>
            <AdLink ad={ad(n)} replace />
          </li>
        ))}
      </ul>
      {shown < total && (
        <Button className="mt-3 w-full" onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
    </Dialog>
  );
}
