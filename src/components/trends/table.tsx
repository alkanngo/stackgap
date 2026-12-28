"use client";

import { useState } from "react";
import type { Line } from "./chart";
import { Metric } from "@/components/metric";
import { monthName, percent, shareAt, type Month } from "./model";

const TEXT = { ok: "complete", partial: "incomplete", gap: "no data" } as const;

/** The chart as a table. The rows are built when it is opened. */
export function TrendTable({
  months,
  range: [from, to],
  lines,
}: {
  months: readonly Month[];
  range: [number, number];
  lines: readonly Line[];
}) {
  const [open, setOpen] = useState(false);
  const indexes = open ? Array.from({ length: to - from + 1 }, (_, i) => to - i) : [];
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
        Every month as a table
      </summary>
      {open && (
        <div
          role="region"
          aria-label="Monthly shares"
          tabIndex={0}
          className="across max-h-[28rem] overflow-auto border-y border-ink"
        >
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              Share of ads naming each skill, newest month first
            </caption>
            <thead className="sticky top-0 bg-surface">
              <tr className="border-b border-ink">
                <th scope="col" className="py-2 pr-2 text-left font-semibold">
                  Month
                </th>
                <th scope="col" className="px-2 py-2 text-left font-semibold">
                  Texts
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
                const { month, status } = months[i]!;
                return (
                  <tr
                    key={month}
                    className={`border-b border-hairline ${status === "ok" ? "" : "text-ink-2"}`}
                  >
                    <th scope="row" className="py-1.5 pr-2 text-left font-normal whitespace-nowrap">
                      {monthName(month)}
                    </th>
                    <td className="px-2 py-1.5">{TEXT[status]}</td>
                    {lines.map(({ series }) => {
                      const share = shareAt(series, months, i);
                      return (
                        <td key={series.slug} className="px-2 py-1.5 text-right">
                          {share === null ? (
                            "no data"
                          ) : (
                            <Metric
                              id="trend.month.share"
                              params={{ skill: series.slug, month }}
                              value={share}
                              format={percent}
                            />
                          )}
                        </td>
                      );
                    })}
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
