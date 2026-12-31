"use client";

import { Button } from "@/components/button";
import { Metric } from "@/components/metric";
import { isUnfinished } from "@/hn/quarters";
import type { HnLine } from "./hn-chart";
import { quarterName, shareOf, type Quarter } from "./hn-model";
import { Mark } from "./mark";
import { percent } from "./model";

/** The figures of one quarter. */
export function HnReadout({
  quarters,
  lines,
  readOn,
  cursor,
  onCursor,
}: {
  quarters: readonly Quarter[];
  lines: readonly HnLine[];
  readOn: string;
  cursor: number;
  onCursor: (index: number) => void;
}) {
  const { quarter, ads, threads } = quarters[cursor]!;
  return (
    <section aria-labelledby="readout-title" className="text-sm" data-testid="readout">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="readout-title"
          className="text-base font-bold whitespace-nowrap"
          data-number-source="quarter name"
        >
          {quarterName(quarter)}
        </h3>
        <div className="flex">
          <Button
            variant="quiet"
            aria-label="Previous quarter"
            disabled={cursor <= 0}
            onClick={() => onCursor(cursor - 1)}
          >
            <span aria-hidden="true">‹</span>
          </Button>
          <Button
            variant="quiet"
            aria-label="Next quarter"
            disabled={cursor >= quarters.length - 1}
            onClick={() => onCursor(cursor + 1)}
          >
            <span aria-hidden="true">›</span>
          </Button>
        </div>
      </div>
      {/* Two lines' room, so that stepping does not move the page. */}
      <p data-testid="quarter-posts" className="min-h-10 text-ink-2">
        <Metric id="trend.hn.quarter.total" params={{ quarter }} value={ads} /> posts in{" "}
        <span data-number-source="hn_totals.threads">{threads}</span>{" "}
        {threads === 1 ? "monthly thread" : "monthly threads"}.
        {isUnfinished(quarter, readOn) && " The quarter is not over yet."}
      </p>
      <table className="w-full border-collapse">
        <caption className="sr-only">Share of posts naming each skill</caption>
        <thead>
          <tr className="border-b border-ink text-xs lg:text-sm">
            <th scope="col" className="py-1.5 text-left font-semibold">
              Skill
            </th>
            <th scope="col" className="py-1.5 pl-2 text-right font-semibold">
              Share
            </th>
            <th scope="col" className="py-1.5 pl-4 text-right font-semibold">
              Posts
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ series, slot }) => {
            const params = { skill: series.slug, quarter };
            return (
              <tr key={series.slug} data-skill={series.slug} className="border-b border-hairline">
                <th scope="row" className="py-2 text-left font-normal">
                  <span className="flex items-center gap-1.5">
                    <Mark slot={slot} />
                    <span className="font-semibold">{series.name}</span>
                  </span>
                </th>
                <td className="py-2 pl-2 text-right text-base font-bold">
                  <Metric
                    id="trend.hn.quarter.share"
                    params={params}
                    value={shareOf(series, quarters, cursor) ?? 0}
                    format={percent}
                  />
                </td>
                <td className="py-2 pl-4 text-right text-ink-2">
                  <Metric
                    id="trend.hn.quarter.ads"
                    params={params}
                    value={series.ads[cursor] ?? 0}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
