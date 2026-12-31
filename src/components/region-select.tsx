"use client";

import type { ReactNode } from "react";
/**
 * The one region selector of /, /jobs and reports (SPEC 11.3): a native select in the form
 * language of the filters, the live ads of each region in its choices, and one quiet line under it.
 * It only shows and reports the choice; `useRegion` keeps it in the address.
 */
import type { MetricParams } from "@/lib/metrics/bind";
import { REGIONS, type Region } from "@/contract";
import { formatCount } from "@/lib/format";
import { parseRegion, REGION_NAMES } from "@/lib/regions";
import { Metric } from "./metric";

export type RegionInfo = {
  /** Live ads per region; a region left out shows no number. */
  counts?: Partial<Record<Region, number>>;
  publicSite?: Region[];
  /** The live set's window in days (`live_window`). */
  windowDays?: number | null;
  /** Live ads that lie outside every named region or have no stated place. */
  outside?: number | null;
};

const regionParams = (region: Region): MetricParams | undefined =>
  region === "worldwide" ? undefined : { region };

export function RegionSelect({
  value,
  onChange,
  counts,
  windowDays,
  outside,
  frozen = false,
  className = "",
  after,
}: RegionInfo & {
  /** Words that close the line under the selector. */
  after?: ReactNode;
  value: Region;
  onChange: (next: Region) => void;
  /** The numbers are a report's, not today's: no live query stands behind them. */
  frozen?: boolean;
  className?: string;
}) {
  const note =
    value === "europe" ? (
      "Includes Sweden."
    ) : value === "remote" ? (
      "Remote ads often require living in the named country."
    ) : value === "worldwide" && outside ? (
      <>
        {frozen ? (
          <span data-number-source="frozen report">{formatCount(outside)}</span>
        ) : (
          <Metric id="ads.live.outside" value={outside} />
        )}{" "}
        {outside === 1 ? "ad is elsewhere or states" : "ads are elsewhere or state"} no place.
      </>
    ) : null;
  return (
    <div data-region-select className={`flex min-w-0 flex-col items-start ${className}`}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        Region
        <span className="relative block">
          <select
            name="region"
            value={value}
            onChange={(e) => onChange(parseRegion(e.target.value))}
            data-number-source="live ads per region"
            className="min-h-11 max-w-full cursor-pointer appearance-none rounded-control border border-edge bg-raised pr-8 pl-2.5 text-sm font-normal hover:border-ink"
          >
            {REGIONS.map((region) => {
              const n = counts?.[region];
              const traced = n !== undefined && !frozen;
              return (
                <option
                  key={region}
                  value={region}
                  data-metric={traced ? "ads.live" : undefined}
                  data-metric-params={
                    traced && region !== "worldwide"
                      ? JSON.stringify(regionParams(region))
                      : undefined
                  }
                  data-value={traced ? n : undefined}
                >
                  {n === undefined
                    ? REGION_NAMES[region]
                    : `${REGION_NAMES[region]} (${formatCount(n)})`}
                </option>
              );
            })}
          </select>
          <svg
            aria-hidden="true"
            viewBox="0 0 12 8"
            className="pointer-events-none absolute top-1/2 right-3 w-3 -translate-y-1/2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path d="M1 1.5 6 6.5 11 1.5" />
          </svg>
        </span>
      </label>
      {(windowDays || note || after) && (
        <p data-region-note className="pt-0.5 text-xs text-ink-2">
          {windowDays ? (
            <>
              Published in the last{" "}
              {frozen ? (
                <span data-number-source="frozen report">{windowDays}</span>
              ) : (
                <Metric id="live.window.days" value={windowDays} />
              )}{" "}
              days.
            </>
          ) : null}
          {windowDays && note ? " " : null}
          {note}
          {after && " "}
          {after}
        </p>
      )}
    </div>
  );
}
