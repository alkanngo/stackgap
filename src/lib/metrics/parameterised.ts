/**
 * Metrics that depend on something: a skill, a stack, a filter, an ad, a month or a report.
 * `$1`, `$2`, ... are the keys of `params`, in order (see ./bind.ts). Scripts import this file
 * without the `@/` alias, hence the relative path.
 */
import { z } from "zod";
import {
  monthSchema,
  quarterSchema,
  regionSchema,
  skillSlugSchema,
  sourceSchema,
  trendStatusSchema,
  workplaceSchema,
} from "../../contract";
import { inRegion, liveRegion as region } from "./region";
import type { SqlMetric } from "./registry";

const skill = skillSlugSchema;
/** A stack: the skills someone says they have. May be empty. */
const stack = z.array(skillSlugSchema).max(500);
const id = z.string().min(1).max(200);
/** The frozen block of a report to read; left out is the one it was made for. */
const frozen = regionSchema.nullish();
/** An optional filter list; an empty one is no filter. */
const filterList = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .max(500)
    .nullish()
    .transform((v) => (v?.length ? v : null));

function metric(
  metricId: string,
  label: string,
  description: string,
  params: z.ZodObject,
  sql: string,
): SqlMetric {
  return { kind: "sql", id: metricId, label, description, params, sql };
}

/** SPEC section 2 in half-weights: required 4, unknown 3, preferred 2. */
const WEIGHT = "case k.requirement when 'required' then 4 when 'unknown' then 3 else 2 end";

/**
 * Every live ad of the region bound to `$r` with a score (2 skills or more): what it asks
 * (`total`), what `$1` has (`have`) and how many skills it names (`n`).
 */
const scored = (r: number) => `with scored as (
  select l.ad_id as id,
    count(*) as n,
    sum(${WEIGHT}) as total,
    coalesce(sum(${WEIGHT}) filter (where k.skill_slug = any($1::text::text[])), 0) as have
  from live_ads l
  join ad_skills k on k.ad_id = l.ad_id
  where ${inRegion(r)}
  group by l.ad_id
  having count(*) >= 2
)`;

/**
 * Advice counts only ads that name this many skills or more (SPEC 11.4); the others are counted
 * apart. A test holds it to FULL_SKILLS of src/lib/match.
 */
const FULL = 4;

/** Whether one of the ad's skills, not yet in `$1`, would take `s` over the line. */
const ONE_MORE = `exists (
  select 1 from ad_skills k
  where k.ad_id = s.id and not k.skill_slug = any($1::text::text[])
    and 10 * (s.have + ${WEIGHT}) >= 7 * s.total)`;

/** A whole percent, rounded down: 70 or more exactly when the ad is over the line. */
const PERCENT = "(100 * have / total)";

/**
 * A version 2 report holds a block per region under `regions` and its names under `named`; `$n`
 * picks one, and without it the region the report was made for. A version 1 report is one block.
 */
const BLOCK = (n: number) => `(case when payload ? 'regions'
    then payload #> array['regions', coalesce($${n}::text, payload ->> 'region')]
    else payload end)`;
const NAMES = (n: number) => `(case when payload ? 'regions'
    then payload #> array['named', coalesce($${n}::text, payload ->> 'region')]
    else payload -> 'named' end)`;

const REPORT = (from: string, path: string) =>
  `select (${from} #>> ${path})::int as value from reports where id = $1::text`;

export const PARAMETERISED: readonly SqlMetric[] = [
  metric(
    "skill.ads",
    "Ads asking for a skill",
    "Live ads that ask for the skill.",
    z.object({ skill, region }),
    `select count(*)::int as value
from live_ads l
join ad_skills k on k.ad_id = l.ad_id
where k.skill_slug = $1::text and ${inRegion(2)}`,
  ),
  metric(
    "stack.over",
    "Ads over the 70% line",
    "Scored live ads where the stack covers at least 70% of the weight.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select count(*)::int as value from scored where 10 * have >= 7 * total`,
  ),
  metric(
    "stack.short",
    "Ads below the line",
    "Scored live ads where the stack covers less than 70% of the weight.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select count(*)::int as value from scored where 10 * have < 7 * total`,
  ),
  ...(["", ".thin"] as const).map((kind) =>
    metric(
      `stack.moved${kind}`,
      kind
        ? "Thin ads one more skill also moves over the line"
        : "Ads one more skill moves over the line",
      "Scored live ads that are below the line with the stack and over it with the skill added, " +
        (kind
          ? "among those naming only two or three skills: they are not advised on, but match."
          : "among those naming four skills or more."),
      z.object({ skills: stack, skill, region }),
      `${scored(3)},
added as (
  select k.ad_id, ${WEIGHT} as weight
  from ad_skills k
  where k.skill_slug = $2::text and not k.skill_slug = any($1::text::text[])
)
select count(*)::int as value
from scored s
join added x on x.ad_id = s.id
where s.n ${kind ? "<" : ">="} ${FULL}
  and 10 * s.have < 7 * s.total and 10 * (s.have + x.weight) >= 7 * s.total`,
    ),
  ),
  metric(
    "stack.reach.one",
    "Ads 1 skill away",
    "Scored live ads below the line that some one further skill would take over it.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select count(*)::int as value from scored s
where 10 * s.have < 7 * s.total and ${ONE_MORE}`,
  ),
  metric(
    "stack.reach.further",
    "Ads 2 or more skills away",
    "Scored live ads below the line that no single further skill would take over it.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select count(*)::int as value from scored s
where 10 * s.have < 7 * s.total and not ${ONE_MORE}`,
  ),
  ...(["", ".thin"] as const).map((kind) =>
    metric(
      `stack.pair${kind}`,
      kind
        ? "Thin ads two more skills also move over the line"
        : "Ads two more skills move over the line",
      "Scored live ads that are below the line with the stack and over it with both skills added, " +
        (kind
          ? "among those naming only two or three skills: they are not advised on, but match."
          : "among those naming four skills or more."),
      z.object({ skills: stack, first: skill, second: skill, region }),
      `${scored(4)},
added as (
  select k.ad_id, sum(${WEIGHT}) as weight
  from ad_skills k
  where k.skill_slug in ($2::text, $3::text) and not k.skill_slug = any($1::text::text[])
  group by k.ad_id
)
select count(*)::int as value
from scored s
join added x on x.ad_id = s.id
where s.n ${kind ? "<" : ">="} ${FULL}
  and 10 * s.have < 7 * s.total and 10 * (s.have + x.weight) >= 7 * s.total`,
    ),
  ),
  metric(
    "stack.match.median",
    "Median match",
    "Median over scored live ads of the match in whole percent (rounded down), rounded down.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select floor(percentile_cont(0.5) within group (order by ${PERCENT}))::int as value
from scored`,
  ),
  metric(
    "stack.match.average",
    "Average match",
    "Mean over scored live ads of the match in whole percent (rounded down), rounded down.",
    z.object({ skills: stack, region }),
    `${scored(2)}
select floor(sum(${PERCENT}) / count(*))::int as value from scored having count(*) > 0`,
  ),
  metric(
    "job.match",
    "Match of one ad",
    "Share of the ad's skill weight that the stack covers, in whole percent, rounded down. " +
      "No value when the ad has fewer than 2 skills.",
    z.object({ id, skills: stack }),
    `select (100 * coalesce(sum(${WEIGHT}) filter (where k.skill_slug = any($2::text::text[])), 0)
  / sum(${WEIGHT}))::int as value
from ad_skills k
where k.ad_id = $1::text
having count(*) >= 2`,
  ),
  metric(
    "job.weight",
    "Weight of one skill in an ad",
    "A must-have weighs 2, a skill not marked 1.5, a nice to have 1.",
    z.object({ id, skill }),
    `select (${WEIGHT})::float8 / 2 as value
from ad_skills k
where k.ad_id = $1::text and k.skill_slug = $2::text`,
  ),
  metric(
    "job.weight.total",
    "Skill weight of one ad",
    "The weights of all the skills in the ad, added up.",
    z.object({ id }),
    `select (sum(${WEIGHT})::float8 / 2) as value from ad_skills k where k.ad_id = $1::text`,
  ),
  metric(
    "job.skills",
    "Skills in one ad",
    "Tracked skills the ad names.",
    z.object({ id }),
    "select count(*)::int as value from ad_skills where ad_id = $1::text",
  ),
  metric(
    "jobs.count",
    "Jobs matching the filters",
    "Live ads that pass every filter. A country matches any place of the ad. minMatch and over " +
      "apply to scored ads only.",
    z.object({
      q: z
        .string()
        .max(100)
        .nullish()
        .transform((v) => v?.trim() || null),
      sources: filterList(sourceSchema),
      workplace: filterList(workplaceSchema),
      skills: filterList(skillSlugSchema),
      country: z
        .string()
        .regex(/^[A-Za-z]{2}$/)
        .nullish(),
      minMatch: z.number().int().min(0).max(100).nullish(),
      over: z.boolean().nullish(),
      mySkills: stack.nullish().transform((v) => v ?? []),
      region,
    }),
    `with filtered as (
  select a.id,
    count(k.skill_slug) as n,
    coalesce(sum(${WEIGHT}), 0) as total,
    coalesce(sum(${WEIGHT}) filter (where k.skill_slug = any($8::text::text[])), 0) as have
  from live_ads l
  join ads a on a.id = l.ad_id
  left join ad_skills k on k.ad_id = a.id
  where ${inRegion(9)}
    and ($1::text is null
      or strpos(lower(a.title), lower($1::text)) > 0
      or strpos(lower(a.company), lower($1::text)) > 0)
    and ($2::text is null or a.source::text = any($2::text::text[]))
    and ($3::text is null or l.workplace::text = any($3::text::text[]))
    and ($4::text is null or not exists (
      select 1 from unnest($4::text::text[]) as wanted(slug)
      where not exists (
        select 1 from ad_skills w where w.ad_id = a.id and w.skill_slug = wanted.slug)))
    and ($5::text is null or l.locations @> jsonb_build_array(
      jsonb_build_object('country', upper($5::text))))
  group by a.id
)
select count(*)::int as value
from filtered
where ($6::int is null or (n >= 2 and 100 * have >= $6::int * total))
  and ($7::boolean is null or (n >= 2 and (10 * have >= 7 * total) = $7::boolean))`,
  ),
  metric(
    "trend.month.ads",
    "Ads asking for a skill in a month",
    "Historical ads of the month that ask for the skill. No value for a gap.",
    z.object({ skill, month: monthSchema }),
    `select coalesce(m.ads, 0)::int as value
from trend_totals t
left join trend_months m on m.month = t.month and m.skill_slug = $1::text
where t.month = $2::text and t.status <> 'gap'`,
  ),
  metric(
    "trend.month.total",
    "Historical ads in a month",
    "Historical ads published in the month, a repost counted once. No value for a gap.",
    z.object({ month: monthSchema }),
    "select total_ads as value from trend_totals where month = $1::text and status <> 'gap'",
  ),
  metric(
    "trend.month.share",
    "Share of a month's ads",
    "Ads asking for the skill divided by all ads of the month, 0 to 1. No value for a gap.",
    z.object({ skill, month: monthSchema }),
    `select coalesce(m.ads, 0)::float8 / t.total_ads as value
from trend_totals t
left join trend_months m on m.month = t.month and m.skill_slug = $1::text
where t.month = $2::text and t.status <> 'gap' and t.total_ads > 0`,
  ),
  ...(["first", "last"] as const).map((end) =>
    metric(
      `trend.period.${end}`,
      `Share in the ${end} month of a period`,
      `Share in the ${end} month between from and to (inclusive) that is not a gap, 0 to 1.`,
      z.object({ skill, from: monthSchema, to: monthSchema }),
      `select coalesce(m.ads, 0)::float8 / t.total_ads as value
from trend_totals t
left join trend_months m on m.month = t.month and m.skill_slug = $1::text
where t.month between $2::text and $3::text and t.status <> 'gap' and t.total_ads > 0
order by t.month ${end === "first" ? "asc" : "desc"}
limit 1`,
    ),
  ),
  metric(
    "trend.months.status",
    "Months of history by quality",
    "Aggregated months that are complete (ok), partial or a gap.",
    z.object({ status: trendStatusSchema }),
    "select count(*)::int as value from trend_totals where status::text = $1::text",
  ),
  metric(
    "trend.period.share",
    "Share of a period's ads",
    "Ads asking for the skill in the complete (ok) months from from to to, divided by all ads " +
      "of those months, 0 to 1.",
    z.object({ skill, from: monthSchema, to: monthSchema }),
    `select sum(coalesce(m.ads, 0))::float8 / nullif(sum(t.total_ads), 0) as value
from trend_totals t
left join trend_months m on m.month = t.month and m.skill_slug = $1::text
where t.month between $2::text and $3::text and t.status = 'ok'`,
  ),
  metric(
    "trend.live.change",
    "Change from a period to today",
    "The share of live Platsbanken ads that ask for the skill minus its share of the ads of the " +
      "complete months of the period, both 0 to 1.",
    z.object({ skill, from: monthSchema, to: monthSchema }),
    `with open as (
  select distinct on (a.company, coalesce(a.text_hash, a.id)) a.id
  from live_ads v
  join ads a on a.id = v.ad_id
  where a.source = 'platsbanken'
  order by a.company, coalesce(a.text_hash, a.id), a.published_at, a.id
),
now as (
  select count(k.ad_id)::float8 / nullif(count(*), 0) as share
  from open a
  left join ad_skills k on k.ad_id = a.id and k.skill_slug = $1::text
),
then_ as (
  select coalesce(sum(m.ads), 0)::float8 / nullif(sum(t.total_ads), 0) as share
  from trend_totals t
  left join trend_months m on m.month = t.month and m.skill_slug = $1::text
  where t.status = 'ok' and t.month between $2::text and $3::text
)
select now.share - then_.share as value from now cross join then_`,
  ),
  metric(
    "trend.growth.top",
    "Largest growth of a skill's share",
    "The largest factor by which any skill's share of ads grew from the complete months of the " +
      "period to the live Platsbanken ads, among skills in at least 1 % of the ads then and " +
      "5 % now.",
    z.object({ from: monthSchema, to: monthSchema }),
    `with open as (
  select distinct on (a.company, coalesce(a.text_hash, a.id)) a.id
  from live_ads v
  join ads a on a.id = v.ad_id
  where a.source = 'platsbanken'
  order by a.company, coalesce(a.text_hash, a.id), a.published_at, a.id
),
past as (
  select m.skill_slug, sum(m.ads)::float8 / (
    select sum(total_ads) from trend_totals
    where status = 'ok' and month between $1::text and $2::text
  ) as share
  from trend_months m
  join trend_totals t on t.month = m.month and t.status = 'ok'
  where t.month between $1::text and $2::text
  group by m.skill_slug
),
present as (
  select k.skill_slug, count(*)::float8 / (select count(*) from open) as share
  from open a
  join ad_skills k on k.ad_id = a.id
  group by k.skill_slug
)
select max(present.share / past.share) as value
from past
join present using (skill_slug)
where past.share >= 0.01 and present.share >= 0.05`,
  ),
  metric(
    "trend.live.share",
    "Share of live Platsbanken ads",
    "Live Platsbanken ads that ask for the skill, divided by all of them, 0 to 1. As in the " +
      "history, an employer's copies of one text count once. Their texts are complete.",
    z.object({ skill }),
    `with open as (
  select distinct on (a.company, coalesce(a.text_hash, a.id)) a.id
  from live_ads v
  join ads a on a.id = v.ad_id
  where a.source = 'platsbanken'
  order by a.company, coalesce(a.text_hash, a.id), a.published_at, a.id
)
select count(k.ad_id)::float8 / nullif(count(*), 0) as value
from open a
left join ad_skills k on k.ad_id = a.id and k.skill_slug = $1::text`,
  ),
  metric(
    "trend.hn.quarter.total",
    "Hacker News posts in a quarter",
    'Top-level posts of the quarter\'s "Who is hiring?" threads; deleted, dead, flagged and empty ones are left out.',
    z.object({ quarter: quarterSchema }),
    "select ads as value from hn_totals where quarter = $1::text",
  ),
  metric(
    "trend.hn.quarter.ads",
    "Hacker News posts asking for a skill in a quarter",
    "Posts of the quarter that name the skill.",
    z.object({ skill, quarter: quarterSchema }),
    `select coalesce(q.ads, 0)::int as value
from hn_totals t
left join hn_quarters q on q.quarter = t.quarter and q.skill_slug = $1::text
where t.quarter = $2::text`,
  ),
  metric(
    "trend.hn.quarter.share",
    "Share of a quarter's Hacker News posts",
    "Posts naming the skill divided by all posts of the quarter, 0 to 1.",
    z.object({ skill, quarter: quarterSchema }),
    `select coalesce(q.ads, 0)::float8 / t.ads as value
from hn_totals t
left join hn_quarters q on q.quarter = t.quarter and q.skill_slug = $1::text
where t.quarter = $2::text and t.ads > 0`,
  ),
  metric(
    "trend.hn.period.posts",
    "Hacker News posts in a period",
    "Posts of the quarters from from to to.",
    z.object({ from: quarterSchema, to: quarterSchema }),
    "select sum(ads)::int as value from hn_totals where quarter between $1::text and $2::text",
  ),
  metric(
    "trend.hn.period.share",
    "Share of a period's Hacker News posts",
    "Posts of the quarters from from to to that name the skill, divided by all their posts, " +
      "0 to 1.",
    z.object({ skill, from: quarterSchema, to: quarterSchema }),
    `select sum(coalesce(q.ads, 0))::float8 / nullif(sum(t.ads), 0) as value
from hn_totals t
left join hn_quarters q on q.quarter = t.quarter and q.skill_slug = $1::text
where t.quarter between $2::text and $3::text`,
  ),
  ...(["change", "growth"] as const).map((kind) =>
    metric(
      `trend.hn.${kind}`,
      kind === "change"
        ? "Change in share of Hacker News posts"
        : "Growth of a skill's share of Hacker News posts",
      kind === "change"
        ? "The skill's share of the posts from since to until minus its share from from to to."
        : "The skill's share of the posts from since to until divided by its share from from to to.",
      z.object({
        skill,
        from: quarterSchema,
        to: quarterSchema,
        since: quarterSchema,
        until: quarterSchema,
      }),
      `with shares as (
  select
    sum(coalesce(q.ads, 0)) filter (where t.quarter between $2::text and $3::text)::float8
      / nullif(sum(t.ads) filter (where t.quarter between $2::text and $3::text), 0) as before,
    sum(coalesce(q.ads, 0)) filter (where t.quarter between $4::text and $5::text)::float8
      / nullif(sum(t.ads) filter (where t.quarter between $4::text and $5::text), 0) as after
  from hn_totals t
  left join hn_quarters q on q.quarter = t.quarter and q.skill_slug = $1::text
)
select ${kind === "change" ? "after - before" : "after / nullif(before, 0)"} as value from shares`,
    ),
  ),
  metric(
    "boards.live.source",
    "Job boards of a provider",
    "Boards of the provider with at least one live ad.",
    z.object({ source: sourceSchema, region }),
    `select count(distinct a.board)::int as value
from live_ads l
join ads a on a.id = l.ad_id
where a.source::text = $1::text and ${inRegion(2)}`,
  ),
  metric(
    "ads.live.country",
    "Live ads in a country",
    "Live ads with a place in this ISO 3166-1 alpha-2 country.",
    z.object({ country: z.string().regex(/^[A-Za-z]{2}$/), region }),
    `select count(*)::int as value
from live_ads l
where l.locations @> jsonb_build_array(jsonb_build_object('country', upper($1::text)))
  and ${inRegion(2)}`,
  ),
  metric(
    "ads.live.workplace",
    "Live ads by workplace",
    "Live ads that are onsite, hybrid, remote or unknown.",
    z.object({ workplace: workplaceSchema, region }),
    `select count(*)::int as value
from live_ads l
where l.workplace::text = $1::text and ${inRegion(2)}`,
  ),
  metric(
    "ingest.last.source",
    "Last ingest of a source",
    "When the newest successful or partly successful ingest of the source finished.",
    z.object({ source: sourceSchema }),
    `select to_char(max(finished_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as value
from ingest_runs
where status in ('ok', 'partial') and source::text = $1::text`,
  ),
  metric(
    "report.count",
    "A report's ad counts",
    "Scored, unscored, over or short, as frozen in the report.",
    z.object({ id, count: z.enum(["scored", "unscored", "over", "short"]), region: frozen }),
    REPORT(BLOCK(3), "array['counts', $2::text]"),
  ),
  metric(
    "report.live",
    "Live ads in a report",
    "Live ads when the report was made.",
    z.object({ id, region: frozen }),
    REPORT(BLOCK(2), "'{totals,liveAds}'"),
  ),
  metric(
    "report.source",
    "Ads of a source in a report",
    "Live ads from the source when the report was made.",
    z.object({ id, source: sourceSchema, region: frozen }),
    REPORT(BLOCK(3), "array['totals', 'bySource', $2::text]"),
  ),
  metric(
    "report.skill.ads",
    "Ads asking for a skill in a report",
    "Live ads asking for one of the report's skills when it was made.",
    z.object({ id, skill, region: frozen }),
    `select (entry ->> 'ads')::int as value
from reports, jsonb_array_elements(${BLOCK(3)} -> 'skills') as entry
where reports.id = $1::text and entry ->> 'slug' = $2::text`,
  ),
  metric(
    "report.histogram",
    "A bar of a report's histogram",
    "Scored ads in one 10% band of match, bucket 0 to 9, as frozen in the report.",
    z.object({ id, bucket: z.number().int().min(0).max(9), region: frozen }),
    REPORT(BLOCK(3), "array['histogram', $2::text]"),
  ),
  metric(
    "report.moved",
    "Ads moved by a report's next best skill",
    "Ads the next best skill would have moved over the line, as frozen in the report.",
    z.object({ id, region: frozen }),
    REPORT(BLOCK(2), "'{nextBest,adsMoved}'"),
  ),
  metric(
    "report.next.moved",
    "Ads one of a report's next skills would move",
    "Ads the skill alone would have moved over the line, as frozen in the report.",
    z.object({ id, skill, region: frozen }),
    `select (entry ->> 'adsMoved')::int as value
from reports, jsonb_array_elements(${NAMES(3)} -> 'next') as entry
where reports.id = $1::text and entry ->> 'slug' = $2::text`,
  ),
  metric(
    "report.match.percent",
    "Match of an ad named in a report",
    "Share of the ad's skill weight the report's skills covered, as frozen in the report.",
    z.object({ id, ad: id, region: frozen }),
    `select (entry ->> 'percent')::int as value
from reports, jsonb_array_elements(${NAMES(3)} -> 'matches') as entry
where reports.id = $1::text and entry ->> 'id' = $2::text`,
  ),
  metric(
    "report.reach",
    "Ads by how many skills away, in a report",
    "Scored ads that one, two, or three or more further skills would take over the line, taking each ad's heaviest missing skills first, as frozen in the report.",
    z.object({ id, group: z.enum(["one", "two", "more"]), region: frozen }),
    REPORT(NAMES(3), "array['groups', $2::text]"),
  ),
  metric(
    "report.match.band",
    "Ads of a match range in a report",
    "Scored ads below the line by match: far is 0 to 29%, mid 30 to 49%, near 50 to 69%. For reports that did not keep how many skills each ad was short.",
    z.object({ id, band: z.enum(["far", "mid", "near"]), region: frozen }),
    `select sum(h.ads::int)::int as value
from reports,
  jsonb_array_elements_text(${BLOCK(3)} -> 'histogram') with ordinality as h(ads, place)
where reports.id = $1::text
  and h.place between case $2::text when 'far' then 1 when 'mid' then 4 else 6 end
    and case $2::text when 'far' then 3 when 'mid' then 5 else 7 end`,
  ),
];
