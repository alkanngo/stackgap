"use client";

import { useState } from "react";
import { Metric } from "@/components/metric";
import { isUnfinished } from "@/hn/quarters";
import type { HnLine } from "./hn-chart";
import { quarterName, shareOf, type Quarter } from "./hn-model";
import { percent } from "./model";

/** The chart as a table. The rows are built when it is opened. */
export function HnTable({
  quarters,
  lines,
  readOn,
}: {
  quarters: readonly Quarter[];
  lines: readonly HnLine[];
  readOn: string;
}) {
  const [open, setOpen] = useState(false);
  const indexes = open ? quarters.map((_, i) => i).reverse() : [];
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
        Every quarter as a table
      </summary>
      {open && (
        <div
          role="region"
          aria-label="Quarterly shares"
          tabIndex={0}
          className="across max-h-[28rem] overflow-auto border-y border-ink"
        >
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              Share of posts naming each skill, newest quarter first
            </caption>
            <thead className="sticky top-0 bg-surface">
              <tr className="border-b border-ink">
                <th scope="col" className="py-2 pr-2 text-left font-semibold">
                  Quarter
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  Posts
                </th>
                {lines.map(({ series }) => (
                  <th key={series.slug} scope="col" className="px-2 py-2 text-right font-semibold">
                    {series.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {indexes.map((i) => {
                const { quarter, ads } = quarters[i]!;
                return (
                  <tr key={quarter} className="border-b border-hairline">
                    <th
                      scope="row"
                      className="py-1.5 pr-2 text-left font-normal whitespace-nowrap"
                      data-number-source="quarter name"
                    >
                      {quarterName(quarter)}
                      {isUnfinished(quarter, readOn) && " (not over)"}
                    </th>
                    <td className="px-2 py-1.5 text-right">
                      <Metric id="trend.hn.quarter.total" params={{ quarter }} value={ads} />
                    </td>
                    {lines.map(({ series }) => (
                      <td key={series.slug} className="px-2 py-1.5 text-right">
                        <Metric
                          id="trend.hn.quarter.share"
                          params={{ skill: series.slug, quarter }}
                          value={shareOf(series, quarters, i) ?? 0}
                          format={percent}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
