import { getSql } from "@/db/client";
import { MIN_SKILLS_FOR_SCORE, SOURCES, type Source } from "@/contract";
import { getDataDate } from "./data-date";

export type Stats = {
  liveAds: number;
  scorableAds: number;
  companies: number;
  bySource: { source: Source; ads: number }[];
  dataDate: string | null;
};

export async function getStats(): Promise<Stats> {
  const sql = getSql();
  const [totals] = await sql<{ live: number; scorable: number; companies: number }[]>`
    select
      count(*)::int as live,
      count(*) filter (
        where (select count(*) from ad_skills k where k.ad_id = a.id) >= ${MIN_SKILLS_FOR_SCORE}
      )::int as scorable,
      count(distinct lower(a.company))::int as companies
    from ads a
    where a.closed_at is null`;
  const rows = await sql<{ source: Source; ads: number }[]>`
    select source, count(*)::int as ads from ads where closed_at is null group by source`;
  const counts = new Map(rows.map((r) => [r.source, r.ads]));
  return {
    liveAds: totals?.live ?? 0,
    scorableAds: totals?.scorable ?? 0,
    companies: totals?.companies ?? 0,
    bySource: SOURCES.map((source) => ({ source, ads: counts.get(source) ?? 0 })),
    dataDate: await getDataDate(sql),
  };
}
