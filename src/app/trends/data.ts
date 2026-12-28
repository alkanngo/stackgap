/** What /trends reads on the server. Numbers follow the queries in src/lib/metrics. */
import "server-only";
import { getSql } from "@/db/client";
import { getTrends } from "@/server/trends";
import { runMetric } from "@/lib/metrics/run";
import {
  comparablePeriods,
  toMonths,
  toSeries,
  type Month,
  type Series,
} from "@/components/trends/model";

export type Mover = { slug: string; before: number; after: number; change: number };
export type Comparison = NonNullable<ReturnType<typeof comparablePeriods>>;

export type TrendsData = {
  months: Month[];
  series: Series[];
  counts: { ok: number; partial: number; gap: number; ads: number };
  /**
   * Share of the open Platsbanken ads per skill, copies counted once as in the months; a skill
   * in none of them is missing.
   */
  live: Record<string, number>;
  liveAds: number;
  comparison: Comparison | null;
  movers: Mover[];
  /** Skills that some month of the history names. */
  historical: string[];
};

/** A calendar month list even with no skill chosen. */
const ANY_SKILL = "java";

async function movers({ before, after }: Comparison): Promise<Mover[]> {
  const sql = getSql();
  return sql<Mover[]>`
    with periods as (
      select p.period, sum(t.total_ads) as total
      from (values (1, ${before.from}::text, ${before.to}::text),
                   (2, ${after.from}::text, ${after.to}::text)) as p(period, lo, hi)
      join trend_totals t on t.month between p.lo and p.hi and t.status = 'ok'
      group by p.period
    ),
    counts as (
      select m.skill_slug as slug,
        coalesce(sum(m.ads) filter (where t.month between ${before.from} and ${before.to}), 0) as a,
        coalesce(sum(m.ads) filter (where t.month between ${after.from} and ${after.to}), 0) as b
      from trend_months m
      join trend_totals t on t.month = m.month and t.status = 'ok'
      group by m.skill_slug
    )
    select slug,
      a::float8 / x.total as before,
      b::float8 / y.total as after,
      b::float8 / y.total - a::float8 / x.total as change
    from counts
    join periods x on x.period = 1
    join periods y on y.period = 2
    order by change desc, slug`;
}

async function liveShares() {
  const sql = getSql();
  const rows = await sql<{ slug: string; share: number }[]>`
    with open as (
      select distinct on (company, coalesce(text_hash, id)) id
      from ads
      where closed_at is null and source = 'platsbanken'
      order by company, coalesce(text_hash, id), published_at, id
    ),
    total as (select count(*)::int as n from open)
    select k.skill_slug as slug, count(*)::float8 / total.n as share
    from open join ad_skills k on k.ad_id = open.id cross join total
    group by k.skill_slug, total.n`;
  return Object.fromEntries(rows.map((r) => [r.slug, r.share]));
}

async function historicalSkills(): Promise<string[]> {
  const rows = await getSql()<{ slug: string }[]>`
    select distinct skill_slug as slug from trend_months where ads > 0 order by 1`;
  return rows.map((r) => r.slug);
}

export async function loadTrendsPage(skills: readonly string[]): Promise<TrendsData> {
  const status = (s: string) => runMetric("trend.months.status", { status: s }).then(Number);
  const [series, ok, partial, gap, ads, live, historical, liveAds] = await Promise.all([
    getTrends(skills.length ? skills : [ANY_SKILL]),
    status("ok"),
    status("partial"),
    status("gap"),
    runMetric("trends.ads").then(Number),
    liveShares(),
    historicalSkills(),
    runMetric("ads.live.platsbanken").then(Number),
  ]);
  const months = series[0] ? toMonths(series[0]) : [];
  const comparison = comparablePeriods(months);
  return {
    months,
    series: skills.length ? series.map(toSeries) : [],
    counts: { ok, partial, gap, ads },
    live,
    liveAds,
    historical,
    comparison,
    movers: comparison ? await movers(comparison) : [],
  };
}
