"use client";

import { formatPercent } from "@/lib/format";
import NextLink from "next/link";
import { RegionLink as Link } from "@/components/region-link";
import { withRegion } from "@/components/region-href";
import type { Region } from "@/contract";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import type { AdLine } from "@/field/summary";
import { jobPath } from "./ad-sheet";
import { AdTitle } from "./ad-title";

const PAGE = 30;

/** One ad as a link: title, company and how much of it the stack covers. */
export function AdLink({
  ad,
  fresh = false,
  best = false,
  replace = false,
  adding,
  reaches,
  note,
  openings = 1,
  figure,
  region,
}: {
  ad: AdLine;
  /** In a list by missing skill: the match with that skill. */
  reaches?: number;
  fresh?: boolean;
  /**
   * Among the best matches: the row leads with the percentage it is ordered by, and every row is one
   * height, so that a new order shifts nothing.
   */
  best?: boolean;
  /** From a sheet: its step in the history becomes the ad's. */
  replace?: boolean;
  /** The skill that `ad.after` counts as added. */
  adding?: string;
  /** A line under the company: what the ad still asks for. */
  note?: React.ReactNode;
  /** How many ads of this title and company the row stands for. */
  openings?: number;
  /** Among the best matches: what stands for the percentage, where it is a metric of its own. */
  figure?: React.ReactNode;
  /** A report's region, which its ads keep though the address may not name it. */
  region?: Region;
}) {
  const Row = region ? NextLink : Link;
  return (
    <Row
      href={region ? withRegion(jobPath(ad.id), region) : jobPath(ad.id)}
      prefetch={false}
      replace={replace}
      data-replace={replace || undefined}
      data-number-source="ad"
      className={`group flex gap-2 py-1 sm:py-1.5 ${
        best ? "h-full min-h-16 items-start" : "min-h-12 items-baseline"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span
          // whole, on as many lines as it takes: nothing of an ad is cut
          className="block text-xs leading-tight font-semibold wrap-anywhere group-hover:underline sm:text-sm"
        >
          <AdTitle title={ad.title} language={ad.language} />
        </span>
        {/* a long company name gives way, never the count after it */}
        <span className="flex text-xs text-ink-3">
          {fresh && <strong className="mr-1 font-bold text-over">new</strong>}
          <span className="min-w-0 wrap-anywhere">{ad.company}</span>
          {openings > 1 && (
            <span className="shrink-0 whitespace-pre">
              {" · "}
              <span data-number-source="ad">{openings}</span> openings
            </span>
          )}
        </span>
        {note}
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
      ) : ad.after === undefined ? (
        // One width among the best matches, so that no row's words re-wrap another's title.
        <span
          className={`shrink-0 text-right text-sm leading-tight text-ink-2 ${best ? "w-[5.5rem]" : ""}`}
        >
          {best ? (
            <strong className="block text-base font-bold text-ink">
              {figure ?? formatPercent(ad.percent!)}
            </strong>
          ) : ad.percent === null ? (
            "No score"
          ) : (
            formatPercent(ad.percent)
          )}
          {ad.skills && (
            // the share weighs required skills more, so the count beside it can seem not to fit
            <span className={`block text-xs text-ink-3 ${best ? "" : "max-sm:sr-only"}`}>
              {ad.skills.matched} of {ad.skills.asked} skills
            </span>
          )}
        </span>
      ) : null}
    </Row>
  );
}

/** One row for each title of a company: where it stands first, and how many ads it stands for. */
function collapse(total: number, ad: (n: number) => AdLine) {
  const rows = new Map<string, { n: number; openings: number }>();
  for (let n = 0; n < total; n++) {
    const { title, company } = ad(n);
    const key = `${company}\n${title}`;
    const row = rows.get(key);
    if (row) row.openings++;
    else rows.set(key, { n, openings: 1 });
  }
  return [...rows.values()];
}

function Ads({ total, ad, adding }: { total: number; ad: (n: number) => AdLine; adding?: string }) {
  const [shown, setShown] = useState(PAGE);
  const rows = collapse(total, ad);
  return (
    <>
      <ul className="divide-y divide-hairline">
        {rows.slice(0, shown).map(({ n, openings }) => (
          <li key={n}>
            <AdLink ad={ad(n)} adding={adding} openings={openings} replace />
          </li>
        ))}
      </ul>
      {shown < rows.length && (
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
  const rows = collapse(section.total, (n) => section.ad(n).line);
  const shown = rows.slice(0, all ? rows.length : FIRST);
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
        {shown.map(({ n, openings }) => {
          const { line, reaches } = section.ad(n);
          return (
            <li key={n}>
              <AdLink ad={line} reaches={reaches} openings={openings} replace />
            </li>
          );
        })}
      </ul>
      {shown.length < rows.length && (
        <Button variant="quiet" className="-ml-3.5" onClick={() => setAll(true)}>
          Show all {section.total} with {section.name}
        </Button>
      )}
    </section>
  );
}

/** A list in the panel: as high as it is, up to a height, and past that it scrolls. */
function Docked({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => ref.current!.focus({ preventScroll: true }), []);
  // a dialog in the page's flow: not modal, so that the field beside it stays as it is
  return (
    <dialog open ref={ref} aria-labelledby={id} tabIndex={-1} className="ad-docked">
      <div className="flex items-start justify-between gap-3">
        <h2 id={id} className="self-center text-base font-bold">
          {title}
        </h2>
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="ad-docked-body">{children}</div>
    </dialog>
  );
}

/** The ads of one group of dots. Mount it anew for another group. */
export function AdList({
  title,
  total,
  ad,
  adding,
  panel,
  inline,
  tabs,
  sections,
  others,
  onClose,
}: {
  /** Part of the page, where another list stood, and no dialog over it. */
  inline?: boolean;
  /** In place of one list: the ads by the skill they miss. */
  sections?: Section[];
  /** After the sections: the ads of the group that no section holds. */
  others?: { title: string; total: number; ad: (n: number) => AdLine };
  title: string;
  /** Other lists of the same kind, to change to without closing. */
  tabs?: { key: string; label: React.ReactNode; selected: boolean; onSelect: () => void }[];
  total: number;
  /** The n-th ad of the group. */
  ad: (n: number) => AdLine;
  adding?: string;
  /** On a wide screen the list stands here: left of the line, or in the matches' list's place. */
  panel?: { left: number; width: number };
  onClose: () => void;
}) {
  const body = (
    <>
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
        <>
          {sections.map((section) => (
            <Missing key={section.key} section={section} />
          ))}
          {others && others.total > 0 && (
            <section aria-label={others.title}>
              <h3 className="mt-3 text-base font-bold">{others.title}</h3>
              <Ads total={others.total} ad={others.ad} />
            </section>
          )}
        </>
      ) : (
        <Ads key={title} total={total} ad={ad} adding={adding} />
      )}
    </>
  );
  if (inline)
    return (
      <Docked title={title} onClose={onClose}>
        {body}
      </Docked>
    );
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
      {body}
    </Dialog>
  );
}
