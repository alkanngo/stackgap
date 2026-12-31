/** What the Hacker News view of /trends reads. Numbers follow the queries in src/lib/metrics. */
import "server-only";
import { getSql } from "@/db/client";
import { getHiringTrends, HN_READ_ON } from "@/server/trends";
import { runMetric } from "@/lib/metrics/run";
import { defaultSkills, leadingRiser } from "@/components/trends/model";
import {
  HN_MIN_POSTS,
  hnPeriods,
  type HnPeriods,
  type HnSeries,
  type Quarter,
} from "@/components/trends/hn-model";

/** A skill's share in the first full year and in the last four finished quarters. */
export type HnMover = { slug: string; before: number; after: number; change: number };

export type HnData = {
  quarters: Quarter[];
  series: HnSeries[];
  periods: HnPeriods | null;
  movers: HnMover[];
  lead: (HnMover & { multiple: number }) | null;
  defaults: string[];
  /** Skills that some quarter names. */
  historical: string[];
  posts: number;
  threads: number;
  /** The extractor on 40 posts of these threads; null before the evaluation has run. */
  accuracy: { precision: number; recall: number; sample: number; other: number } | null;
  /** The day the threads were read, `YYYY-MM-DD`. */
  readOn: string;
};

async function periodShares({ before, after }: HnPeriods) {
  const sql = getSql();
  return sql<HnMover[]>`
    with totals as (
      select
        sum(ads) filter (where quarter between ${before.from} and ${before.to})::float8 as x,
        sum(ads) filter (where quarter between ${after.from} and ${after.to})::float8 as y
      from hn_totals
    ),
    counts as (
      select skill_slug as slug,
        coalesce(sum(ads) filter (where quarter between ${before.from} and ${before.to}), 0) as a,
        coalesce(sum(ads) filter (where quarter between ${after.from} and ${after.to}), 0) as b
      from hn_quarters
      group by skill_slug
    )
    select slug, a / x as before, b / y as after, b / y - a / x as change
    from counts cross join totals
    where greatest(a, b) >= ${HN_MIN_POSTS}
    order by slug`;
}

async function findings() {
  const quarters = await getSql()<Quarter[]>`
    select quarter, threads, ads from hn_totals where ads > 0 order by quarter`;
  const periods = hnPeriods(quarters, HN_READ_ON);
  const movers = periods ? [...(await periodShares(periods))] : [];
  const found = leadingRiser(movers.map((m) => ({ ...m, today: m.after })));
  let lead: HnData["lead"] = null;
  if (periods && found) {
    const { before, after } = periods;
    const multiple = await runMetric("trend.hn.growth", {
      skill: found.slug,
      from: before.from,
      to: before.to,
      since: after.from,
      until: after.to,
    });
    lead = { ...movers.find((m) => m.slug === found.slug)!, multiple: Number(multiple) };
  }
  return { quarters: [...quarters], periods, movers, lead };
}

async function accuracy(): Promise<HnData["accuracy"]> {
  const [precision, recall, sample, other] = await Promise.all(
    ["precision", "recall", "sample", "other"].map((id) => runMetric(`quality.hn.${id}`)),
  );
  return precision === null || recall === null
    ? null
    : {
        precision: Number(precision),
        recall: Number(recall),
        sample: Number(sample),
        other: Number(other),
      };
}

/** `choose` reads the address once the default skills are known. */
export async function loadHnPage(
  choose: (defaults: readonly string[]) => readonly string[],
): Promise<HnData> {
  const found = await findings();
  const defaults = defaultSkills(found.lead?.slug ?? null);
  const skills = choose(defaults);
  const [series, historical, posts, threads, measured] = await Promise.all([
    skills.length ? getHiringTrends(skills) : [],
    getSql()<{ slug: string }[]>`select distinct skill_slug as slug from hn_quarters order by 1`,
    runMetric("trend.hn.posts").then(Number),
    runMetric("trend.hn.threads").then(Number),
    accuracy(),
  ]);
  return {
    ...found,
    defaults,
    series: series.map((s) => ({ slug: s.slug, name: s.name, ads: s.points.map((p) => p.ads) })),
    historical: historical.map((r) => r.slug),
    posts,
    threads,
    accuracy: measured,
    readOn: HN_READ_ON,
  };
}
