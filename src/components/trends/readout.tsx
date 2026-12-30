"use client";

import { Button } from "@/components/button";
import { Metric } from "@/components/metric";
import type { Line } from "./chart";
import { Mark } from "./mark";
import { monthName, percent, shareAt, type Month } from "./model";

/** The figures of one month, next to the same skills in the ads that are open today. */
export function Readout({
  months,
  shown,
  lines,
  cursor,
  onCursor,
  liveAds,
}: {
  months: readonly Month[];
  /** The months that have a place on the chart, which the buttons step through. */
  shown: readonly number[];
  lines: readonly Line[];
  cursor: number;
  onCursor: (index: number) => void;
  liveAds: number;
}) {
  const month = months[cursor]!;
  const position = shown.indexOf(cursor);
  return (
    <section aria-labelledby="readout-title" className="text-sm">
      {/* Said before the name, so that a month of the history is not taken for today. */}
      <p data-testid="month-role" className="text-xs lg:text-sm text-ink-2">
        A month of the history
      </p>
      <div className="flex items-center justify-between gap-2">
        <h2 id="readout-title" className="text-base font-bold whitespace-nowrap">
          {monthName(month.month)}
        </h2>
        <div className="flex">
          <Button
            variant="quiet"
            aria-label="Previous month"
            disabled={position <= 0}
            onClick={() => onCursor(shown[position - 1]!)}
          >
            <Arrow d="M8 2L4 6l4 4" />
          </Button>
          <Button
            variant="quiet"
            aria-label="Next month"
            disabled={position >= shown.length - 1}
            onClick={() => onCursor(shown[position + 1]!)}
          >
            <Arrow d="M4 2l4 4-4 4" />
          </Button>
        </div>
      </div>

      {/* Room for the longest note, so that scrubbing does not move the page. */}
      <div className="min-h-18 md:min-h-20" data-testid="month-status">
        {month.status === "ok" ? (
          <div className="border-t-4 border-ink pt-1.5">
            <p className="font-semibold">Complete texts</p>
            <p className="mt-0.5 text-xs lg:text-sm text-ink-2">
              Comparable with other complete months and today.
            </p>
          </div>
        ) : (
          <div className="border-t-2 border-dashed border-ink-3 pt-1.5">
            <p className="font-semibold">
              {month.status === "gap" ? "No data" : "Archive incomplete: shares are minimums"}
            </p>
            {month.reason && (
              <p
                data-number-source="trend_totals.reason"
                className="mt-0.5 text-xs lg:text-sm text-ink-2"
              >
                In this month {month.reason}.
              </p>
            )}
          </div>
        )}
      </div>

      <table className="mt-2 w-full border-collapse">
        <caption className="sr-only">Share of ads naming each skill</caption>
        <thead>
          <tr className="border-b border-ink text-xs lg:text-sm">
            <th scope="col" className="py-1.5 text-left font-semibold">
              Skill
            </th>
            <th scope="col" className="py-1.5 pl-2 text-right font-semibold">
              This month
            </th>
            <th scope="col" className="py-1.5 pl-4 text-right font-semibold">
              Open today
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ series, slot, live }) => {
            const share = shareAt(series, months, cursor);
            const adsAt = series.ads[cursor] ?? 0;
            const params = { skill: series.slug, month: month.month };
            return (
              <tr key={series.slug} data-skill={series.slug} className="border-b border-hairline">
                <th scope="row" className="py-2 text-left font-normal">
                  <span className="flex items-center gap-1.5">
                    <Mark slot={slot} />
                    <span className="font-semibold">{series.name}</span>
                  </span>
                </th>
                <td className="py-2 pl-2 text-right">
                  {share === null ? (
                    <span className="text-ink-3">no data</span>
                  ) : (
                    <>
                      <span className="block text-base font-bold">
                        {month.status === "partial" && (
                          <span className="font-normal text-ink-3" title="at least">
                            ≥{" "}
                          </span>
                        )}
                        <Metric
                          id="trend.month.share"
                          params={params}
                          value={share}
                          format={percent}
                        />
                      </span>
                      <span className="block text-xs lg:text-sm whitespace-nowrap text-ink-3">
                        <Metric id="trend.month.ads" params={params} value={adsAt} />{" "}
                        {adsAt === 1 ? "ad" : "ads"}
                      </span>
                    </>
                  )}
                </td>
                <td className="py-2 pl-4 text-right align-top text-base">
                  <Metric
                    id="trend.live.share"
                    params={{ skill: series.slug }}
                    value={live}
                    format={percent}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs lg:text-sm text-ink-3">
        {month.total !== null && (
          <>
            Of <Metric id="trend.month.total" params={{ month: month.month }} value={month.total} />{" "}
            ads that month.{" "}
          </>
        )}
        Today: <Metric id="ads.live.platsbanken" value={liveAds} /> open Platsbanken ads.
      </p>
    </section>
  );
}

function Arrow({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3">
      <path d={d} stroke="currentColor" strokeWidth="1.8" fill="none" />
    </svg>
  );
}
