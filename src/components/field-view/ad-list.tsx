"use client";

import { formatPercent } from "@/lib/format";
import { groupName, namesFew } from "@/lib/match";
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
  best = false,
  replace = false,
  adding,
  reaches,
}: {
  ad: AdLine;
  /** In a list by missing skill: the match with that skill. */
  reaches?: number;
  fresh?: boolean;
  /**
   * Among the best matches: the row leads with the count it is ordered by, and every row is one
   * height, so that a new order shifts nothing.
   */
  best?: boolean;
  /** From a sheet: its step in the history becomes the ad's. */
  replace?: boolean;
  /** The skill that `ad.after` counts as added. */
  adding?: string;
}) {
  return (
    <Link
      href={jobPath(ad.id)}
      prefetch={false}
      replace={replace}
      data-number-source="ad"
      className={`group flex gap-2 py-1 sm:py-1.5 ${
        best ? "h-full min-h-14 items-start sm:min-h-12" : "min-h-12 items-baseline"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs leading-tight font-semibold wrap-anywhere group-hover:underline sm:line-clamp-1 sm:text-sm">
          {ad.title}
        </span>
        <span className="block truncate text-xs text-ink-3">
          {fresh && <strong className="mr-1 font-bold text-over">new</strong>}
          {ad.company}
        </span>
        {ad.after !== undefined && (
          // what the match is now, and what adding the skill would make it
          <span className="block text-sm text-ink-2">
            {formatPercent(ad.percent!)} now,{" "}
            <strong className="text-over">{formatPercent(ad.after)}</strong> with {adding}
          </span>
        )}
      </span>
      {reaches !== undefined ? (
        <strong className="shrink-0 text-sm font-bold text-over">
          <span aria-hidden="true">→ </span>
          <span className="sr-only">would be </span>
          {formatPercent(reaches)}
        </strong>
      ) : best && ad.skills ? (
        <span className="shrink-0 text-right leading-tight">
          <strong className="block text-sm font-bold text-ink">
            {ad.skills.matched} of {ad.skills.asked} skills
          </strong>
          <span className="block text-xs text-ink-3">
            {formatPercent(ad.percent!)}
            {namesFew(ad.skills.asked) && " · names few"}
          </span>
        </span>
      ) : ad.after === undefined ? (
        <span className="shrink-0 text-right text-sm leading-tight text-ink-2">
          {ad.percent === null ? "No score" : formatPercent(ad.percent)}
          {ad.skills && (
            // the share weighs required skills more, so the count beside it can seem not to fit
            <span className="block text-xs text-ink-3 max-sm:sr-only">
              {ad.skills.matched} of {ad.skills.asked}
              {namesFew(ad.skills.asked) && " · names few"}
            </span>
          )}
        </span>
      ) : null}
    </Link>
  );
}

function Ads({
  total,
  ad,
  adding,
  grouped,
}: {
  total: number;
  ad: (n: number) => AdLine;
  adding?: string;
  grouped: boolean;
}) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="divide-y divide-hairline">
        {Array.from({ length: Math.min(shown, total) }, (_, n) => (
          <li key={n}>
            {grouped && ad(n).skills?.matched !== (n ? ad(n - 1).skills?.matched : undefined) && (
              <p
                data-group-heading
                data-number-source="your skills"
                className="pt-3 text-xs font-bold text-ink-2"
              >
                {groupName(ad(n).skills!.matched)}
              </p>
            )}
            <AdLink ad={ad(n)} adding={adding} replace />
          </li>
        ))}
      </ul>
      {shown < total && (
        <Button className="mt-3 w-full" onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
    </>
  );
}

/** The ads that one more skill takes over the line. */
export type Section = {
  key: string;
  name: string;
  count: React.ReactNode;
  total: number;
  ad: (n: number) => { line: AdLine; reaches: number };
  onAdd: () => void;
};

const FIRST = 3;

function Missing({ section }: { section: Section }) {
  const [all, setAll] = useState(false);
  const shown = all ? section.total : Math.min(FIRST, section.total);
  return (
    <section aria-label={section.name} className="border-b border-edge pb-2">
      <h3>
        <button
          type="button"
          onClick={section.onAdd}
          className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-control border border-ink px-3 text-left text-base font-bold hover:bg-surface"
        >
          <span className="min-w-0 wrap-anywhere">
            <span className="sr-only">Add </span>
            <span aria-hidden="true">+ </span>
            {section.name}: {section.count}
          </span>
        </button>
      </h3>
      <ul className="divide-y divide-hairline">
        {Array.from({ length: shown }, (_, n) => {
          const { line, reaches } = section.ad(n);
          return (
            <li key={n}>
              <AdLink ad={line} reaches={reaches} replace />
            </li>
          );
        })}
      </ul>
      {shown < section.total && (
        <Button variant="quiet" className="-ml-3.5" onClick={() => setAll(true)}>
          Show all {section.total} with {section.name}
        </Button>
      )}
    </section>
  );
}

/** The ads of one group of dots. Mount it anew for another group. */
export function AdList({
  title,
  total,
  ad,
  adding,
  panel,
  tabs,
  grouped = false,
  sections,
  onClose,
}: {
  /** In place of one list: the ads by the skill they miss. */
  sections?: Section[];
  title: string;
  /** In the order of the best ads: each count of my skills has a heading. */
  grouped?: boolean;
  /** Other lists of the same kind, to change to without closing. */
  tabs?: { key: string; label: React.ReactNode; selected: boolean; onSelect: () => void }[];
  total: number;
  /** The n-th ad of the group. */
  ad: (n: number) => AdLine;
  adding?: string;
  /** On a wide screen the list stands here, left of the line. */
  panel?: { left: number; width: number };
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      className={panel && "ad-panel"}
      style={
        panel &&
        ({
          "--panel-left": `${panel.left}px`,
          "--panel-width": `${panel.width}px`,
        } as React.CSSProperties)
      }
    >
      {tabs && tabs.length > 1 && (
        <div role="group" aria-label="Skill" className="mb-2 flex flex-wrap gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={tab.selected}
              onClick={tab.onSelect}
              className="min-h-11 cursor-pointer rounded-control border border-edge px-2.5 text-sm font-medium aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface"
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {/* a list of its own for each title, from the top */}
      {sections ? (
        sections.map((section) => <Missing key={section.key} section={section} />)
      ) : (
        <Ads key={title} total={total} ad={ad} adding={adding} grouped={grouped} />
      )}
    </Dialog>
  );
}
