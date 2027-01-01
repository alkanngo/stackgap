import type postgres from "postgres";
import { getSql } from "@/db/client";
import { cleanSnippet } from "@/lib/snippet";
import {
  HALF_WEIGHT,
  LINE_DENOMINATOR,
  LINE_NUMERATOR,
  MIN_SKILLS_FOR_SCORE,
  type LiveLocation,
  type Region,
  type Requirement,
  type Skill,
  type Source,
  type Workplace,
} from "@/contract";
import { FULL_SKILLS } from "@/lib/match/rank";
import { AppError } from "./errors";
import { inRegionSql } from "./live-ads";
import { findSkill, parseSkillSlugs } from "./skills";
import { isoColumn } from "./sql";

export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;
const MAX_QUERY_LENGTH = 100;
/**
 * The order of the best ads (src/lib/match `compareBest`) as one integer: the tier, then the match,
 * then the weight held. Exact while an ad's total half-weight stays below 31 000, and always a safe
 * integer.
 */
const SCORE_SCALE = 1_000_000_000;
/** The match stands above the weight held. */
const SHARE_STEP = 100_000;
const TIER_STEP = 1_000_000_000_000_000;

export type Job = {
  id: string;
  source: Source;
  title: string;
  company: string;
  city: string | null;
  region: string | null;
  country: string | null;
  /** Every place of the ad, each with the posting that names it; empty when none is stated. */
  locations: LiveLocation[];
  /** For a live ad, remote when any of its merged postings is. */
  workplace: Workplace;
  language: string | null;
  url: string;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  closedAt: string | null;
};

export type JobSkill = Skill & { requirement: Requirement; snippet: string };

export type JobSort = "MATCH" | "NEWEST";

export type JobFilter = {
  q?: string | null;
  sources?: readonly Source[] | null;
  workplace?: readonly Workplace[] | null;
  skills?: readonly string[] | null;
  region?: Region | null;
  /** Matches any place of the ad. */
  country?: string | null;
  minMatch?: number | null;
  over?: boolean | null;
  /** Only scored ads that name fewer than `FULL_SKILLS` skills. Not part of the public API. */
  thin?: boolean;
};

export type JobsArgs = {
  filter?: JobFilter | null;
  sort?: JobSort | null;
  mySkills?: readonly string[] | null;
  first?: number | null;
  after?: string | null;
};

export type JobPage = {
  edges: { cursor: string; node: Job }[];
  pageInfo: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
  };
  totalCount: number;
};

/**
 * A company board's closed ad, under the alias `a`: the employer took it down, so nothing of it is
 * served any more, only the title and company that a saved or linked row needs. Platsbanken's
 * closed ads are kept as they were.
 */
function withdrawnSql(sql: postgres.ISql) {
  return sql`(a.closed_at is not null and a.source <> 'platsbanken')`;
}

/**
 * The columns of a `Job`, selected from `ads` under the alias `a` with `live_ads` left joined under
 * `l`: a live ad has the places of all its postings, another its own.
 */
export function jobColumns(sql: postgres.ISql) {
  const gone = withdrawnSql(sql);
  return sql`
    a.id, a.source, a.title, a.company,
    case when not ${gone} then a.city end as city,
    case when not ${gone} then a.region end as region,
    case when not ${gone} then a.country end as country,
    case when ${gone} then 'unknown' else coalesce(l.workplace, a.workplace) end as workplace,
    case when ${gone} then '[]'::jsonb else coalesce(l.locations, (
      select coalesce(jsonb_agg(p.place || jsonb_build_object('url', a.url) order by p.n), '[]')
      from jsonb_array_elements(a.locations) with ordinality as p(place, n)
    )) end as locations,
    a.language,
    case when ${gone} then '' else a.url end as url,
    case when not ${gone} then ${isoColumn(sql, "a.published_at")} end as "publishedAt",
    ${isoColumn(sql, "a.first_seen_at")} as "firstSeenAt",
    ${isoColumn(sql, "a.last_seen_at")} as "lastSeenAt",
    ${isoColumn(sql, "a.closed_at")} as "closedAt"`;
}

type Cursor = {
  sort: JobSort;
  /** The ad's standing among the best, only for sort MATCH. */
  rank: number | null;
  /** published_at with microseconds, so that the keyset comparison is exact. */
  published: string | null;
  id: string;
};

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify([c.sort, c.rank, c.published, c.id])).toString("base64url");
}

function decodeCursor(text: string, sort: JobSort): Cursor {
  const invalid = () => new AppError("BAD_USER_INPUT", "Invalid cursor.");
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(value) || value.length !== 4) throw invalid();
  const [cursorSort, rank, published, id] = value as unknown[];
  if (cursorSort !== sort || typeof id !== "string") throw invalid();
  if (!(sort === "MATCH" ? Number.isSafeInteger(rank) : rank === null)) throw invalid();
  if (
    published !== null &&
    (typeof published !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(published) ||
      Number.isNaN(Date.parse(published)))
  ) {
    throw invalid();
  }
  return { sort, rank: rank as number | null, published, id };
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/** Rows after the cursor in `published_at desc nulls last, id asc` order. */
function afterPublished(sql: postgres.ISql, published: string | null, id: string) {
  if (published === null) return sql`(published_at is null and id collate "C" > ${id})`;
  return sql`(
    published_at < ${published}::text::timestamptz
    or published_at is null
    or (published_at = ${published}::text::timestamptz and id collate "C" > ${id})
  )`;
}

function joinAnd(sql: postgres.ISql, conditions: postgres.Fragment[]) {
  return conditions.reduce((all, one) => sql`${all} and ${one}`, sql`true`);
}

/**
 * The live ads (`live_ads`) that pass `filter`, with `published_at`, `id` and `rank`. `rank` is the SQL side of
 * the match rule and of the order of the best ads; both agree with src/lib/match, which is tested.
 */
export function matchingAds(
  sql: postgres.ISql,
  filter: JobFilter,
  mySkills: string[] | null,
  needsScore: boolean,
) {
  const where: postgres.Fragment[] = [inRegionSql(sql, filter.region)];
  const q = filter.q?.trim();
  if (q) {
    if (q.length > MAX_QUERY_LENGTH) {
      throw new AppError("BAD_USER_INPUT", `q is at most ${MAX_QUERY_LENGTH} characters.`);
    }
    const pattern = `%${escapeLike(q)}%`;
    where.push(sql`(a.title ilike ${pattern} or a.company ilike ${pattern})`);
  }
  if (filter.sources?.length) {
    where.push(sql`a.source::text = any(${[...filter.sources]}::text[])`);
  }
  if (filter.workplace?.length) {
    where.push(sql`l.workplace::text = any(${[...filter.workplace]}::text[])`);
  }
  if (filter.country) {
    if (!/^[a-z]{2}$/i.test(filter.country)) {
      throw new AppError("BAD_USER_INPUT", "country is an ISO 3166-1 alpha-2 code.");
    }
    where.push(sql`exists (
      select 1 from jsonb_array_elements(l.locations) as p(place)
      where p.place ->> 'country' = ${filter.country.toUpperCase()}
    )`);
  }
  if (filter.skills?.length) {
    const wanted = parseSkillSlugs(filter.skills);
    where.push(sql`(
      select count(*) from ad_skills w
      where w.ad_id = a.id and w.skill_slug = any(${wanted}::text[])
    ) = ${wanted.length}::int`);
  }

  if (!needsScore) {
    return sql`
      select a.id, a.published_at, 0::bigint as rank
      from live_ads l join ads a on a.id = l.ad_id
      where ${joinAnd(sql, where)}`;
  }

  const minMatch = filter.minMatch;
  if (minMatch != null && (!Number.isInteger(minMatch) || minMatch < 0 || minMatch > 100)) {
    throw new AppError("BAD_USER_INPUT", "minMatch is a whole percent, 0 to 100.");
  }
  const weight = sql`case k.requirement
    when 'required' then ${HALF_WEIGHT.required}::int
    when 'unknown' then ${HALF_WEIGHT.unknown}::int
    when 'preferred' then ${HALF_WEIGHT.preferred}::int
  end`;
  const scored = sql`n >= ${MIN_SKILLS_FOR_SCORE}::int`;
  const over = sql`${LINE_DENOMINATOR}::int * have >= ${LINE_NUMERATOR}::int * total`;
  const having: postgres.Fragment[] = [];
  if (minMatch != null) having.push(sql`(${scored} and 100 * have >= ${minMatch}::int * total)`);
  if (filter.over === true) having.push(sql`(${scored} and ${over})`);
  if (filter.thin) having.push(sql`(${scored} and n < ${FULL_SKILLS}::int)`);
  if (filter.over === false) having.push(sql`(${scored} and not (${over}))`);

  return sql`
    select id, published_at,
      case
        when not (${scored}) then have
        else (case when not (${over}) then 1 when n >= ${FULL_SKILLS}::int then 3 else 2 end)
            * ${TIER_STEP}::bigint
          + have * ${SCORE_SCALE}::bigint / total * ${SHARE_STEP}::bigint + have
      end as rank
    from (
      select a.id, a.published_at,
        count(k.skill_slug) as n,
        coalesce(sum(${weight}), 0) as total,
        coalesce(sum(${weight}) filter (where k.skill_slug = any(${mySkills ?? []}::text[])), 0) as have
      from live_ads l
      join ads a on a.id = l.ad_id
      left join ad_skills k on k.ad_id = a.id
      where ${joinAnd(sql, where)}
      group by a.id
    ) counted
    where ${joinAnd(sql, having)}`;
}

export async function findJobs(args: JobsArgs): Promise<JobPage> {
  const sql = getSql();
  const sort = args.sort ?? "NEWEST";
  const filter = args.filter ?? {};
  const first = args.first ?? DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(first) || first < 0 || first > MAX_PAGE_SIZE) {
    throw new AppError("BAD_USER_INPUT", `first is between 0 and ${MAX_PAGE_SIZE}.`);
  }
  const needsScore = sort === "MATCH" || filter.minMatch != null || filter.over != null;
  if (needsScore && !args.mySkills) {
    throw new AppError("BAD_USER_INPUT", "mySkills is needed for sort MATCH, minMatch and over.");
  }
  const mySkills = args.mySkills ? parseSkillSlugs(args.mySkills) : null;
  const cursor = args.after ? decodeCursor(args.after, sort) : null;
  const matching = matchingAds(sql, filter, mySkills, needsScore);

  let keyset = sql`true`;
  if (cursor) {
    const rest = afterPublished(sql, cursor.published, cursor.id);
    keyset =
      sort === "MATCH"
        ? sql`(rank < ${cursor.rank}::bigint or (rank = ${cursor.rank}::bigint and ${rest}))`
        : rest;
  }
  const order =
    sort === "MATCH"
      ? sql`rank desc, published_at desc nulls last, id collate "C"`
      : sql`published_at desc nulls last, id collate "C"`;

  const [keys, [count]] = await Promise.all([
    sql<{ id: string; rank: string; published: string | null }[]>`
      select id, rank, ${isoColumn(sql, "published_at", "US")} as published
      from (${matching}) m
      where ${keyset}
      order by ${order}
      limit ${first + 1}`,
    sql<{ n: number }[]>`select count(*)::int as n from (${matching}) m`,
  ]);

  const page = keys.slice(0, first);
  const jobs = await findJobsByIds(page.map((k) => k.id));
  const edges = page.flatMap((key) => {
    const node = jobs.get(key.id);
    if (!node) return [];
    const cursor = encodeCursor({
      sort,
      rank: sort === "MATCH" ? Number(key.rank) : null,
      published: key.published,
      id: key.id,
    });
    return [{ node, cursor }];
  });
  return {
    edges,
    pageInfo: {
      hasNextPage: keys.length > first,
      hasPreviousPage: cursor !== null,
      startCursor: edges[0]?.cursor ?? null,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
    totalCount: count?.n ?? 0,
  };
}

export async function findJobsByIds(ids: readonly string[]): Promise<Map<string, Job>> {
  if (ids.length === 0) return new Map();
  const sql = getSql();
  const rows = await sql<Job[]>`
    select ${jobColumns(sql)}
    from ads a
    left join live_ads l on l.ad_id = a.id
    where a.id = any(${[...ids]}::text[])`;
  return new Map(rows.map((r) => [r.id, r]));
}

/** Closed ads are returned too, so that saved and linked jobs keep working. */
export async function findJob(id: string): Promise<Job | null> {
  return (await findJobsByIds([id])).get(id) ?? null;
}

/** Skills of many ads in one query: required first, then unstated, then preferred. */
export async function findJobSkills(adIds: readonly string[]): Promise<Map<string, JobSkill[]>> {
  const result = new Map<string, JobSkill[]>(adIds.map((id) => [id, []]));
  if (adIds.length === 0) return result;
  const sql = getSql();
  const rows = await sql<
    { adId: string; slug: string; requirement: Requirement; snippet: string }[]
  >`
    select ad_id as "adId", skill_slug as slug, requirement, snippet
    from ad_skills
    where ad_id = any(${[...adIds]}::text[])
      and not exists (select 1 from ads a where a.id = ad_id and ${withdrawnSql(sql)})
    order by ad_id,
      case requirement when 'required' then 0 when 'unknown' then 1 else 2 end,
      skill_slug`;
  for (const { adId, slug, requirement, snippet } of rows) {
    const skill = findSkill(slug);
    // Rows stored before ingest cleaned them are cleaned here.
    if (skill) result.get(adId)?.push({ ...skill, requirement, snippet: cleanSnippet(snippet) });
  }
  return result;
}
