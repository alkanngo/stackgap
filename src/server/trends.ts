import { getSql } from "@/db/client";
import {
  monthSchema,
  quarterSchema,
  type HiringSeries,
  type TrendSeries,
  type TrendStatus,
} from "@/contract";
import hn from "../../data/trends/hn.json";
import { isUnfinished } from "@/hn/quarters";
import { AppError } from "./errors";
import { findSkill, parseSkillSlugs } from "./skills";

export const MAX_TREND_SKILLS = 20;

type Row = {
  slug: string;
  month: string;
  status: TrendStatus;
  reason: string | null;
  ads: number | null;
  totalAds: number | null;
  rawAds: number | null;
};

/**
 * One row per month and skill, over every calendar month between the first and last aggregated
 * one. A month with no aggregate is a gap; a gap has no numbers, never zeros.
 */
async function trendRows(slugs: string[] | null, from: string | null, to: string | null) {
  const sql = getSql();
  const wanted = slugs
    ? sql`select unnest(${slugs}::text[]) as slug`
    : sql`select distinct skill_slug as slug from trend_months`;
  return sql<Row[]>`
    with months as (
      select to_char(d, 'YYYY-MM') as month
      from (
        select to_date(min(month), 'YYYY-MM') as lo, to_date(max(month), 'YYYY-MM') as hi
        from trend_totals
      ) bounds,
      generate_series(bounds.lo::timestamp, bounds.hi::timestamp, interval '1 month') d
    )
    select w.slug, m.month,
      coalesce(t.status::text, 'gap') as status,
      case when t.month is null then 'no aggregate for this month' else t.reason end as reason,
      case when t.status <> 'gap' then coalesce(k.ads, 0) end as ads,
      case when t.status <> 'gap' then t.total_ads end as "totalAds",
      case when t.status <> 'gap' then t.raw_ads end as "rawAds"
    from months m
    cross join (${wanted}) w
    left join trend_totals t on t.month = m.month
    left join trend_months k on k.month = m.month and k.skill_slug = w.slug
    where (${from}::text is null or m.month >= ${from}::text)
      and (${to}::text is null or m.month <= ${to}::text)
    order by m.month, w.slug collate "C"`;
}

function toPoint({ month, status, reason, ads, totalAds, rawAds }: Row) {
  const share = ads !== null && totalAds ? ads / totalAds : null;
  return { month, status, ads, totalAds, rawAds, share, reason };
}

function parseMonth(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!monthSchema.safeParse(value).success) {
    throw new AppError("BAD_USER_INPUT", "A month is written YYYY-MM.");
  }
  return value;
}

export async function getTrends(
  skills: readonly string[],
  from?: string | null,
  to?: string | null,
): Promise<TrendSeries[]> {
  const slugs = parseSkillSlugs(skills, MAX_TREND_SKILLS);
  const rows = await trendRows(slugs, parseMonth(from), parseMonth(to));
  return slugs.map((slug) => ({
    slug,
    name: findSkill(slug)?.name ?? slug,
    points: rows.filter((r) => r.slug === slug).map(toPoint),
  }));
}

/** A free text CSV field, quoted when it holds a separator or a quote (RFC 4180). */
function csvText(value: string | null): string {
  if (value === null) return "";
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Long format, ordered by month then skill. A gap row has empty values. */
export async function trendsCsv(skills?: readonly string[] | null): Promise<string> {
  const slugs = skills?.length ? parseSkillSlugs(skills) : null;
  const rows = await trendRows(slugs, null, null);
  const lines = rows.map((row) => {
    const p = toPoint(row);
    const share = p.share === null ? "" : p.share.toFixed(6);
    const values = [
      p.month,
      row.slug,
      p.status,
      p.ads ?? "",
      p.totalAds ?? "",
      p.rawAds ?? "",
      share,
    ];
    return [...values, csvText(p.reason)].join(",");
  });
  return ["month,skill,status,ads,total_ads,raw_ads,share,reason", ...lines, ""].join("\r\n");
}

/** The day the committed Hacker News threads were read, `YYYY-MM-DD`. */
export const HN_READ_ON: string = hn.generated;

type HiringRow = {
  slug: string;
  quarter: string;
  threads: number;
  ads: number;
  totalAds: number;
};

/** One row per quarter and skill; a skill no post of a quarter names has 0 there. */
async function hiringRows(slugs: string[] | null, from: string | null, to: string | null) {
  const sql = getSql();
  const wanted = slugs
    ? sql`select unnest(${slugs}::text[]) as slug`
    : sql`select distinct skill_slug as slug from hn_quarters`;
  return sql<HiringRow[]>`
    select w.slug, t.quarter, t.threads, coalesce(k.ads, 0) as ads, t.ads as "totalAds"
    from hn_totals t
    cross join (${wanted}) w
    left join hn_quarters k on k.quarter = t.quarter and k.skill_slug = w.slug
    where t.ads > 0
      and (${from}::text is null or t.quarter >= ${from}::text)
      and (${to}::text is null or t.quarter <= ${to}::text)
    order by t.quarter, w.slug collate "C"`;
}

function parseQuarter(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!quarterSchema.safeParse(value).success) {
    throw new AppError("BAD_USER_INPUT", "A quarter is written YYYY-Qn.");
  }
  return value;
}

export async function getHiringTrends(
  skills: readonly string[],
  from?: string | null,
  to?: string | null,
): Promise<HiringSeries[]> {
  const slugs = parseSkillSlugs(skills, MAX_TREND_SKILLS);
  const rows = await hiringRows(slugs, parseQuarter(from), parseQuarter(to));
  return slugs.map((slug) => ({
    slug,
    name: findSkill(slug)?.name ?? slug,
    points: rows
      .filter((r) => r.slug === slug)
      .map(({ quarter, threads, ads, totalAds }) => ({
        quarter,
        threads,
        ads,
        totalAds,
        share: ads / totalAds,
      })),
  }));
}

/** Long format, ordered by quarter then skill. `unfinished` marks a quarter not yet over. */
export async function hiringCsv(skills?: readonly string[] | null): Promise<string> {
  const slugs = skills?.length ? parseSkillSlugs(skills) : null;
  const rows = await hiringRows(slugs, null, null);
  const lines = rows.map((r) =>
    [
      r.quarter,
      r.slug,
      r.ads,
      r.totalAds,
      (r.ads / r.totalAds).toFixed(6),
      r.threads,
      isUnfinished(r.quarter, HN_READ_ON) ? "yes" : "no",
    ].join(","),
  );
  return ["quarter,skill,posts,total_posts,share,threads,unfinished", ...lines, ""].join("\r\n");
}
