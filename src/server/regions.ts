/** What the region selector shows beside its choices, from the live set. */
import type postgres from "postgres";
import { getSql } from "@/db/client";
import { REGIONS, type Region } from "@/contract";

export type LiveRegionInfo = {
  counts: Record<Region, number>;
  windowDays: number | null;
  outside: number;
};

export async function getRegionInfo(sql: postgres.ISql = getSql()): Promise<LiveRegionInfo> {
  const [rows, [totals], [window]] = await Promise.all([
    sql<{ region: string; ads: number }[]>`
      select region, count(*)::int as ads
      from live_ads, unnest(regions) as region
      group by region`,
    sql<{ all: number; outside: number }[]>`
      select count(*)::int as all,
        count(*) filter (
          where not regions && array['north-america', 'europe', 'sweden', 'asia-pacific']
        )::int as outside
      from live_ads`,
    sql<{ days: number }[]>`select days from live_window where id = 1`,
  ]);
  const found = new Map(rows.map((r) => [r.region, r.ads]));
  const counts = Object.fromEntries(
    REGIONS.map((r) => [r, r === "worldwide" ? (totals?.all ?? 0) : (found.get(r) ?? 0)]),
  ) as Record<Region, number>;
  return { counts, windowDays: window?.days ?? null, outside: totals?.outside ?? 0 };
}
