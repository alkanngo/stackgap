/** What the pages read on the server, so that the first paint has the content. */
import { cookies } from "next/headers";
import { getSql } from "@/db/client";
import { findJobs, findJobSkills, type Job } from "@/server/jobs";
import { listSavedJobs } from "@/server/saved";
import { parseVisitorId, VISITOR_COOKIE } from "@/server/visitor";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import type { Counts, JobRow, JobsPage } from "./model";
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
    city: j.city,
    country: j.country,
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

/** Countries with a live ad, as ISO codes. */
export async function listCountries(): Promise<string[]> {
  const rows = await getSql()<{ code: string }[]>`
    select distinct upper(country) as code
    from ads
    where closed_at is null and country ~* '^[a-z]{2}$'`;
  return rows.map((r) => r.code);
}
