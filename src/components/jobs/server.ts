/** What the pages read on the server, so that the first paint has the content. */
import { cookies } from "next/headers";
import { getSql } from "@/db/client";
import type { Region } from "@/contract";
import { findJobs, findJobSkills, type Job } from "@/server/jobs";
import { inRegionSql } from "@/server/live-ads";
import { listSavedJobs } from "@/server/saved";
import { parseVisitorId, VISITOR_COOKIE } from "@/server/visitor";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import { countryLiesIn, type Counts, type JobRow, type JobsPage } from "./model";
import { toFilter, toSearch, type JobsParams } from "./params";
import { countThinMatches } from "./thin-count";

export const PAGE_SIZE = 20;

async function withSkills(jobs: readonly Job[]): Promise<JobRow[]> {
  const skills = await findJobSkills(jobs.map((j) => j.id));
  return jobs.map((j) => ({
    id: j.id,
    source: j.source,
    title: j.title,
    company: j.company,
    locations: j.locations,
    language: j.language,
    workplace: j.workplace,
    url: j.url,
    publishedAt: j.publishedAt,
    closedAt: j.closedAt,
    skills: (skills.get(j.id) ?? []).map(({ slug, name, requirement }) => ({
      slug,
      name,
      requirement,
    })),
  }));
}

/** The first page and its counts for a visitor with the example stack. */
export async function loadList(p: JobsParams): Promise<{ page: JobsPage; counts: Counts }> {
  const filter = toFilter(p);
  const mySkills = [...EXAMPLE_SKILLS];
  const count = (over: boolean) => findJobs({ filter: { ...filter, over }, mySkills, first: 0 });
  const [found, over, short, thin] = await Promise.all([
    findJobs({
      filter,
      mySkills,
      sort: p.sort === "match" ? "MATCH" : "NEWEST",
      first: PAGE_SIZE,
    }),
    count(true),
    count(false),
    countThinMatches(toSearch(p), mySkills),
  ]);
  return {
    page: {
      jobs: await withSkills(found.edges.map((e) => e.node)),
      total: found.totalCount,
      endCursor: found.pageInfo.endCursor,
      hasNextPage: found.pageInfo.hasNextPage,
    },
    counts: {
      all: found.totalCount,
      over: over.totalCount,
      short: short.totalCount,
      thin,
    },
  };
}

export async function loadSaved(): Promise<JobRow[]> {
  const visitor = parseVisitorId((await cookies()).get(VISITOR_COOKIE)?.value);
  return withSkills(await listSavedJobs(visitor));
}

/**
 * The countries that occur among the live ads of the region, as ISO codes: those of the places
 * that lie in it, so that Europe offers no country of an ad's other places.
 */
export async function listCountries(region: Region = "worldwide"): Promise<string[]> {
  const sql = getSql();
  const rows = await sql<{ code: string }[]>`
    select distinct p.place ->> 'country' as code
    from live_ads l, jsonb_array_elements(l.locations) as p(place)
    where p.place ->> 'country' is not null and ${inRegionSql(sql, region)}`;
  return rows.map((r) => r.code).filter((code) => countryLiesIn(code, region));
}
