/** What /trends reads on the server. Numbers follow the queries in src/lib/metrics. */
import "server-only";
import { getSql } from "@/db/client";
import { getDataDate } from "@/server/data-date";
import { getTrends } from "@/server/trends";
import { runMetric } from "@/lib/metrics/run";
import {
  comparablePeriods,
  defaultSkills,
  leadingRiser,
  toMonths,
  toSeries,
  type Month,
  type Series,
} from "@/components/trends/model";

/** A skill's share in the first complete period, in the latest one and among today's live ads. */
export type Mover = { slug: string; before: number; middle: number; today: number; change: number };
export type Comparison = NonNullable<ReturnType<typeof comparablePeriods>>;

export type TrendsData = {
  months: Month[];
  series: Series[];
  counts: { ok: number; partial: number; gap: number; ads: number };
  /**
   * Share of the live Platsbanken ads per skill, copies counted once as in the months; a skill
   * in none of them is missing.
   */
  live: Record<string, number>;
  liveAds: number;
  comparison: Comparison | null;
  movers: Mover[];
  /** The day the open ads were last read, `YYYY-MM-DD`. */
  readOn: string | null;
  /** The finding the page opens with; null without two complete periods. */
  lead: (Mover & { multiple: number }) | null;
  /** The skills on the chart when the address names none. */
  defaults: string[];
  /** Skills that some month of the history names. */
  historical: string[];
};

/** A calendar month list even with no skill chosen. */
const ANY_SKILL = "java";

async function periodShares({ before, after }: Comparison) {
  const sql = getSql();
  return sql<{ slug: string; before: number; middle: number }[]>`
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
    select slug, a::float8 / x.total as before, b::float8 / y.total as middle
    from counts
    join periods x on x.period = 1
    join periods y on y.period = 2
    order by slug`;
}

async function liveShares() {
  const sql = getSql();
  const rows = await sql<{ slug: string; share: number }[]>`
    with open as (
      select distinct on (a.company, coalesce(a.text_hash, a.id)) a.id
      from live_ads v
      join ads a on a.id = v.ad_id
      where a.source = 'platsbanken'
      order by a.company, coalesce(a.text_hash, a.id), a.published_at, a.id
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

/** What moved from the first complete period to today, and the finding to open with. */
async function findings() {
  const months = toMonths((await getTrends([ANY_SKILL]))[0]!);
  const comparison = comparablePeriods(months);
  const [shares, live, liveAds] = await Promise.all([
    comparison ? periodShares(comparison) : [],
    liveShares(),
    runMetric("trend.live.ads").then(Number),
  ]);
  // With no open ads there is no "today" to compare with.
  const movers: Mover[] = liveAds
    ? shares.map((m) => {
        const today = live[m.slug] ?? 0;
        return { ...m, today, change: today - m.before };
      })
    : [];
  const found = leadingRiser(movers);
  let lead: TrendsData["lead"] = null;
  if (comparison && found) {
    const { from, to } = comparison.before;
    lead = { ...found, multiple: Number(await runMetric("trend.growth.top", { from, to })) };
  }
  const defaults = defaultSkills(found?.slug ?? null);
  return { months, comparison, movers, lead, defaults, live, liveAds };
}

/** `choose` reads the address once the default skills are known. */
export async function loadTrendsPage(
  choose: (defaults: readonly string[]) => readonly string[],
): Promise<TrendsData> {
  const found = await findings();
  const skills = choose(found.defaults);
  const status = (s: string) => runMetric("trend.months.status", { status: s }).then(Number);
  const [series, ok, partial, gap, ads, historical, dataDate] = await Promise.all([
    skills.length ? getTrends(skills) : [],
    status("ok"),
    status("partial"),
    status("gap"),
    runMetric("trends.ads").then(Number),
    historicalSkills(),
    getDataDate(getSql()),
  ]);
  return {
    ...found,
    series: series.map(toSeries),
    counts: { ok, partial, gap, ads },
    historical,
    readOn: dataDate?.slice(0, 10) ?? null,
  };
}
