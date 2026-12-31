/** What the region selector shows beside its choices, from the live set. */
import type postgres from "postgres";
import { getSql } from "@/db/client";
import { REGIONS, type Region } from "@/contract";

export type LiveRegionInfo = {
  counts: Record<Region, number>;
  windowDays: number | null;
  outside: number;
  /** The regions that hold an ad of Sweden's public job site. */
  publicSite: Region[];
};

export async function getRegionInfo(sql: postgres.ISql = getSql()): Promise<LiveRegionInfo> {
  const [rows, [totals], [window]] = await Promise.all([
    sql<{ region: string; ads: number; public: boolean }[]>`
      select region, count(*)::int as ads, bool_or(ad_id like 'platsbanken:%') as public
      from live_ads, unnest(regions) as region
      group by region`,
    sql<{ all: number; outside: number; public: boolean }[]>`
      select count(*)::int as all,
        bool_or(ad_id like 'platsbanken:%') as public,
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
  const publicSite = REGIONS.filter((r) =>
    r === "worldwide" ? totals?.public : rows.some((row) => row.region === r && row.public),
  );
  return { counts, windowDays: window?.days ?? null, outside: totals?.outside ?? 0, publicSite };
}
