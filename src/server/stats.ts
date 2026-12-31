import { getSql } from "@/db/client";
import {
  MIN_SKILLS_FOR_SCORE,
  SOURCES,
  type LiveWindow,
  type Region,
  type Source,
} from "@/contract";
import { getDataDate } from "./data-date";
import { getLiveWindow, inRegionSql } from "./live-ads";

export type Stats = {
  liveAds: number;
  scorableAds: number;
  companies: number;
  bySource: { source: Source; ads: number }[];
  dataDate: string | null;
  window: LiveWindow | null;
};

export async function getStats(region?: Region | null): Promise<Stats> {
  const sql = getSql();
  const [totals] = await sql<{ live: number; scorable: number; companies: number }[]>`
    select
      count(*)::int as live,
      count(*) filter (
        where (select count(*) from ad_skills k where k.ad_id = a.id) >= ${MIN_SKILLS_FOR_SCORE}
      )::int as scorable,
      count(distinct lower(a.company))::int as companies
    from live_ads l
    join ads a on a.id = l.ad_id
    where ${inRegionSql(sql, region)}`;
  const rows = await sql<{ source: Source; ads: number }[]>`
    select a.source, count(*)::int as ads
    from live_ads l
    join ads a on a.id = l.ad_id
    where ${inRegionSql(sql, region)}
    group by a.source`;
  const counts = new Map(rows.map((r) => [r.source, r.ads]));
  return {
    liveAds: totals?.live ?? 0,
    scorableAds: totals?.scorable ?? 0,
    companies: totals?.companies ?? 0,
    bySource: SOURCES.map((source) => ({ source, ads: counts.get(source) ?? 0 })),
    dataDate: await getDataDate(sql),
    window: await getLiveWindow(sql),
  };
}
