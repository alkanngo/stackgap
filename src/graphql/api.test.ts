import { getIntrospectionQuery } from "graphql";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { closeDb, getSql } from "@/db/client";
import { fieldPayloadSchema, REGIONS, reportPayloadV2Schema } from "@/contract";
import { GET as getCsv } from "@/app/trends.csv/route";
import { GET as getField } from "@/app/api/field/route";
import { METRICS } from "@/lib/metrics/registry";
import { runMetric } from "@/lib/metrics/run";
import { createTestDatabase, insertAd } from "@/server/testing";
import { consume } from "@/server/rate-limit";
import { handleGraphQL } from "./handler";
import { ENDPOINT, gql } from "./testing";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

type Page = {
  jobs: {
    totalCount: number;
    pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean; endCursor: string | null };
    edges: { node: { id: string } }[];
  };
};

const JOBS = `query($filter: JobFilter, $sort: JobSort!, $mySkills: [String!], $first: Int!, $after: String) {
  jobs(filter: $filter, sort: $sort, mySkills: $mySkills, first: $first, after: $after) {
    totalCount pageInfo { hasNextPage hasPreviousPage endCursor } edges { node { id } } } }`;

async function walk(variables: Record<string, unknown>, first: number) {
  const ids: string[] = [];
  let after: string | null = null;
  do {
    const res: Awaited<ReturnType<typeof gql<Page>>> = await gql<Page>(JOBS, {
      sort: "NEWEST",
      ...variables,
      first,
      after,
    });
    expect(res.errors).toBeUndefined();
    ids.push(...res.data.jobs.edges.map((e) => e.node.id));
    after = res.data.jobs.pageInfo.hasNextPage ? res.data.jobs.pageInfo.endCursor : null;
  } while (after);
  return ids;
}

beforeAll(async () => {
  vi.stubEnv("TRUST_PROXY", "1");
  database = await createTestDatabase();
  const sql = getSql();
  // 30 ads with many ties: three publication times (one of them none) and three skill sets.
  for (let i = 0; i < 30; i++) {
    await insertAd({
      id: String(i).padStart(2, "0"),
      source: i < 20 ? "platsbanken" : i < 25 ? "greenhouse" : "ashby",
      publishedAt: [null, "2026-12-01T10:00:00Z", "2026-12-02T10:00:00.123456Z"][i % 3],
      title: i === 4 ? "Senior 100% Frontend_Engineer" : undefined,
      company: i < 2 ? "Acme" : i < 4 ? "ACME" : `Company ${i}`,
      country: i < 10 ? "SE" : "ES",
      workplace: i < 5 ? "remote" : "onsite",
      skills:
        i % 3 === 0
          ? { react: "required", typescript: "preferred" }
          : i % 3 === 1
            ? { python: "required", sql: "unknown", react: "preferred" }
            : { go: "required" },
    });
  }
  await insertAd({ id: "closed", closedAt: "2026-12-03T00:00:00Z", skills: { react: "required" } });
  await sql`
    insert into ingest_runs (source, board, started_at, finished_at, status)
    values ('platsbanken', 'all', '2026-12-20T00:00:00Z', '2026-12-20T01:00:00Z', 'ok'),
           ('ashby', 'x', '2026-12-21T00:00:00Z', '2026-12-21T01:00:00Z', 'failed')`;
  await sql`
    insert into trend_totals (month, total_ads, raw_ads, status, reason)
    values ('2026-01', 200, 230, 'ok', null),
      ('2026-02', 0, 0, 'gap', 'no Data/IT ads in the source'),
      ('2026-04', 100, 100, 'partial', 'sentences removed; 40 % of "usual"')`;
  await sql`
    insert into trend_months (month, skill_slug, ads)
    values ('2026-01', 'react', 50), ('2026-04', 'go', 10)`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await database?.drop();
});

describe("queries", () => {
  test("stats and skills count live ads only", async () => {
    const res = await gql(`{
      stats { liveAds scorableAds companies dataDate bySource { source ads } }
      skills { slug ads } }`);
    expect(res.errors).toBeUndefined();
    expect(res.data.stats).toEqual({
      liveAds: 30,
      scorableAds: 20,
      companies: 27,
      dataDate: "2026-12-20T01:00:00.000Z",
      bySource: [
        { source: "PLATSBANKEN", ads: 20 },
        { source: "GREENHOUSE", ads: 5 },
        { source: "ASHBY", ads: 5 },
        { source: "LEVER", ads: 0 },
      ],
    });
    const skills = res.data.skills as { slug: string; ads: number }[];
    expect(skills.slice(0, 2)).toEqual([
      { slug: "react", ads: 20 },
      { slug: "go", ads: 10 },
    ]);
  });

  test.each([
    { sort: "NEWEST" },
    { sort: "MATCH", mySkills: ["react"] },
    { sort: "MATCH", mySkills: [] },
  ])("pagination has no gaps or duplicates: %o", async (variables) => {
    const whole = await walk(variables, 50);
    expect(whole).toHaveLength(30);
    expect(new Set(whole).size).toBe(30);
    for (const size of [1, 4, 7]) expect(await walk(variables, size)).toEqual(whole);
  });

  test("of equal matches, more matched skills come first, then the newer ad", async () => {
    // Every scored ad is a full match: three skills held (i % 3 == 1) or two (i % 3 == 0).
    const variables = { sort: "MATCH", mySkills: ["react", "typescript", "python", "sql"] };
    const order = (ids: string[]) =>
      ids.map((id) => {
        const i = Number(id.split(":")[1]);
        return { skills: [2, 3, 0][i % 3]!, published: [0, 1, 2][i % 3]! };
      });
    const whole = await walk(variables, 50);
    expect(order(whole).map((a) => a.skills)).toEqual([
      ...Array<number>(10).fill(3),
      ...Array<number>(10).fill(2),
      ...Array<number>(10).fill(0),
    ]);
    // Cursors carry the tie-break: a page boundary inside a tie loses nothing.
    expect(await walk(variables, 3)).toEqual(whole);

    // Same match and same number of skills: the newer ad first, however old the other.
    const skills = { react: "required", typescript: "preferred" } as const;
    const old = await insertAd({ id: "tie-old", publishedAt: "2023-10-04T00:00:00Z", skills });
    const fresh = await insertAd({ id: "tie-new", publishedAt: "2026-12-30T00:00:00Z", skills });
    // The fixture's ads of this group have no date: they stay last, behind even a 2023 ad.
    const two = (await walk(variables, 3)).slice(10, 22);
    expect(two.slice(0, 2)).toEqual([fresh, old]);
    await getSql()`delete from ads where id in (${old}, ${fresh})`;
  });

  test("an ad published between two pages does not shift the next page", async () => {
    const before = await walk({}, 50);
    const page = await gql<Page>(JOBS, { sort: "NEWEST", first: 5 });
    const id = await insertAd({ id: "new", publishedAt: "2026-12-30T00:00:00Z" });
    const next = await gql<Page>(JOBS, {
      sort: "NEWEST",
      first: 5,
      after: page.data.jobs.pageInfo.endCursor,
    });
    await getSql()`delete from ads where id = ${id}`;
    expect(next.data.jobs.edges.map((e) => e.node.id)).toEqual(before.slice(5, 10));
    expect(next.data.jobs.pageInfo.hasPreviousPage).toBe(true);
  });

  test("filters", async () => {
    const count = async (filter: Record<string, unknown>, mySkills?: string[]) => {
      const res = await gql<Page>(JOBS, { sort: "NEWEST", first: 1, filter, mySkills });
      expect(res.errors).toBeUndefined();
      return res.data.jobs.totalCount;
    };
    expect(await count({})).toBe(30);
    expect(await count({ sources: ["GREENHOUSE", "ASHBY"] })).toBe(10);
    expect(await count({ workplace: ["REMOTE"] })).toBe(5);
    expect(await count({ country: "se" })).toBe(10);
    expect(await count({ skills: ["react", "python"] })).toBe(10);
    expect(await count({ q: "100% frontend_" })).toBe(1);
    expect(await count({ q: "%" })).toBe(1);
    expect(await count({ q: "acme" })).toBe(4);
    // With react: i%3==0 holds 4 of 6, i%3==1 holds 2 of 9, the rest are unscored.
    expect(await count({ over: true }, ["react"])).toBe(0);
    expect(await count({ over: false }, ["react"])).toBe(20);
    expect(await count({ minMatch: 66 }, ["react"])).toBe(10);
    expect(await count({ minMatch: 67 }, ["react"])).toBe(0);
  });

  test("bad input is refused with a readable message", async () => {
    for (const variables of [
      { sort: "NEWEST", first: 51 },
      { sort: "MATCH", first: 1 },
      { sort: "NEWEST", first: 1, after: "nonsense" },
      { sort: "NEWEST", first: 1, filter: { skills: ["no-such-skill"] } },
    ]) {
      const res = await gql(JOBS, variables);
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    }
  });

  test("job, match and skills", async () => {
    const res = await gql(`{ job(id: "platsbanken:00") {
      publishedAt saved skills { slug requirement snippet } match(mySkills: ["react"]) { have total over ratio } }
      missing: job(id: "platsbanken:nope") { id } }`);
    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      job: {
        publishedAt: null,
        saved: false,
        skills: [
          { slug: "react", requirement: "REQUIRED", snippet: "Evidence for react." },
          { slug: "typescript", requirement: "PREFERRED", snippet: "Evidence for typescript." },
        ],
        match: { have: 4, total: 6, over: false, ratio: 4 / 6 },
      },
      missing: null,
    });
  });

  test("skills, matches and saved flags are batched, not one query per job", async () => {
    const queries: string[] = [];
    // A new pool, so that the hook is in place before any connection is opened.
    await closeDb();
    (getSql().options as { debug: unknown }).debug = (_connection: number, query: string) =>
      queries.push(query);
    const count = async (first: number) => {
      queries.length = 0;
      const res = await gql(
        `{ jobs(first: ${first}) { edges { node { saved skills { slug } match(mySkills: []) { have } } } } }`,
        undefined,
        { cookie: "sg_visitor=6f1c8a52-3a1e-4f0e-9a57-0d7d2f1b9c11" },
      );
      expect(res.errors).toBeUndefined();
      // postgres.js asks each new connection for its array types; that is not ours.
      const ours = queries.filter((q) => !/pg_catalog/.test(q));
      return {
        skills: ours.filter((q) => /from ad_skills/.test(q) && /snippet/.test(q)).length,
        saved: ours.filter((q) => /from saved_ads/.test(q)).length,
        total: ours.length,
      };
    };
    const few = await count(2);
    const many = await count(30);
    expect(few).toMatchObject({ skills: 1, saved: 1 });
    expect(many).toEqual(few);
    await closeDb();
  });
});

describe("limits", () => {
  test("introspection still works", async () => {
    const res = await gql<{ __schema: { queryType: { name: string } } }>(getIntrospectionQuery());
    expect(res.errors).toBeUndefined();
    expect(res.data.__schema.queryType.name).toBe("Query");
  });

  const codes = async (query: string) =>
    (await gql(query)).errors?.map((e) => e.extensions?.code ?? e.message);

  test("cost", async () => {
    const one = `jobs(first: 50) { edges { node { id skills { slug name category requirement snippet } } } }`;
    expect(await codes(`{ ${one} }`)).toBeUndefined();
    expect(await codes(`{ a: ${one} b: ${one} c: ${one} }`)).toEqual(["COST_LIMIT"]);
    expect(
      await codes(`{ ...F ...G } fragment F on Query { a: ${one} b: ${one} }
        fragment G on Query { c: ${one} }`),
    ).toEqual(["COST_LIMIT"]);
  });

  test("aliases, tokens and body size", async () => {
    const aliases = Array.from({ length: 16 }, (_, i) => `a${i}: __typename`).join(" ");
    expect(await codes(`{ ${aliases} }`)).toEqual(["ALIAS_LIMIT"]);
    const long = await gql(`{ ${"__typename ".repeat(1100)} }`);
    expect(long.errors?.[0]?.message).toMatch(/token/i);
    const huge = await gql(`{ __typename } #${"x".repeat(40_000)}`);
    expect(huge.status).toBe(413);
  });

  test("errors that are not ours are masked", async () => {
    const sql = getSql();
    await sql`alter table ingest_runs rename to ingest_runs_gone`;
    const res = await gql(`{ stats { liveAds } }`);
    await sql`alter table ingest_runs_gone rename to ingest_runs`;
    expect(res.errors?.map((e) => e.message)).toEqual(["Unexpected error."]);
    expect(JSON.stringify(res.errors)).not.toContain("ingest_runs");
  });

  test("60 requests a minute for outside callers, 600 for this site's pages", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2027-01-01T00:00:30Z"));
    const from = { "x-forwarded-for": "198.51.100.7" };
    for (let i = 0; i < 60; i++) expect((await gql(`{ __typename }`, {}, from)).status).toBe(200);
    const over = await gql(`{ __typename }`, {}, from);
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("30");
    expect(over.errors?.[0]?.extensions).toEqual({ code: "RATE_LIMITED", retryAfter: 30 });
    const page = await gql(`{ __typename }`, {}, { ...from, origin: "http://localhost:3203" });
    expect(page.status).toBe(200);

    const request = new Request(ENDPOINT, { headers: { "x-forwarded-for": "198.51.100.8" } });
    for (let i = 0; i < 600; i++) await consume("page", request);
    expect((await consume("page", request)).allowed).toBe(false);
    clock.mockRestore();
    // Over 660 database round trips, one at a time: under 1 s alone, past the 5 s
    // default on a heavily loaded machine.
  }, 60_000);

  test("only a hash of the address is stored, and old windows are deleted", async () => {
    const sql = getSql();
    const rows = await sql<{ key: string }[]>`select key from rate_buckets`;
    expect(rows.length).toBeGreaterThan(0);
    for (const { key } of rows) expect(key).toMatch(/^(api|page|report):[0-9a-f]{32}$/);
    await consume("api", new Request(ENDPOINT), Date.parse("2028-01-01T00:00:00Z"));
    const [left] = await sql<{ n: number }[]>`select count(*)::int as n from rate_buckets`;
    expect(left?.n).toBe(1);
  });
});

describe("saved jobs", () => {
  const SAVE = `mutation { saveJob(id: "platsbanken:00") { id saved } }`;
  const origin = "http://localhost:3203";

  test("the cookie is created on the first save only, Secure only on https", async () => {
    expect((await gql(`{ savedJobs { id } }`)).headers.get("set-cookie")).toBeNull();
    const res = await gql(SAVE, {}, { origin });
    expect(res.data).toEqual({ saveJob: { id: "platsbanken:00", saved: true } });
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^sg_visitor=[0-9a-f-]{36}; /);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("Secure");

    const secure = await gql(SAVE, {}, { "x-forwarded-proto": "https" });
    expect(secure.headers.get("set-cookie")).toContain("; Secure");

    const again = await gql(SAVE, {}, { cookie: cookie.split(";")[0]! });
    expect(again.headers.get("set-cookie")).toBeNull();
    const unknown = await gql(`mutation { saveJob(id: "platsbanken:nope") { id } }`);
    expect(unknown.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
    expect(unknown.headers.get("set-cookie")).toBeNull();
  });

  test("saving and unsaving are idempotent and private to the visitor", async () => {
    const cookie = { cookie: "sg_visitor=0b7f2f0e-8a3c-4a53-9c67-6a1f4f7b2d10" };
    await gql(SAVE, {}, cookie);
    await gql(SAVE, {}, cookie);
    await gql(`mutation { saveJob(id: "platsbanken:01") { id } }`, {}, cookie);
    const list = () => gql(`{ savedJobs { id saved } }`, {}, cookie);
    expect((await list()).data.savedJobs).toEqual([
      { id: "platsbanken:01", saved: true },
      { id: "platsbanken:00", saved: true },
    ]);
    const both = await gql(
      `mutation { a: unsaveJob(id: "platsbanken:00") { saved } b: unsaveJob(id: "platsbanken:00") { saved } }`,
      {},
      cookie,
    );
    expect(both.data).toEqual({ a: { saved: false }, b: { saved: false } });
    expect((await list()).data.savedJobs).toEqual([{ id: "platsbanken:01", saved: true }]);
    expect((await gql(`{ savedJobs { id } }`)).data.savedJobs).toEqual([]);
  });

  test("a company board's closed ad is served without its content, also when saved", async () => {
    const closedAt = "2026-12-03T00:00:00Z";
    const skills = { react: "required", typescript: "preferred" } as const;
    const gone = await insertAd({
      id: "gone",
      source: "ashby",
      country: "SE",
      publishedAt: "2026-12-01T00:00:00Z",
      closedAt,
      skills,
    });
    const kept = await insertAd({ id: "gone-too", country: "SE", closedAt, skills });
    const fields = `id title company country locations { url } url publishedAt closedAt
      skills { slug snippet } match(mySkills: ["react"]) { have total over ratio }`;
    const cookie = { cookie: "sg_visitor=3d0c9b52-6f10-4d4e-8e52-2b9a1c7f4a33" };
    const saved = await gql(`mutation { saveJob(id: "${gone}") { ${fields} } }`, {}, cookie);
    const res = await gql(
      `{ gone: job(id: "${gone}") { ${fields} } kept: job(id: "${kept}") { ${fields} }
        savedJobs { ${fields} } }`,
      {},
      cookie,
    );
    expect(res.errors).toBeUndefined();
    const bare = {
      id: gone,
      title: "Title gone",
      company: "Test company",
      country: null,
      locations: [],
      url: "",
      publishedAt: null,
      closedAt: "2026-12-03T00:00:00.000Z",
      skills: [],
      match: { have: 0, total: 0, over: false, ratio: null },
    };
    expect(saved.data.saveJob).toEqual(bare);
    expect(res.data.gone).toEqual(bare);
    expect(res.data.savedJobs).toEqual([bare]);
    const other = res.data.kept as { skills: unknown[]; url: string; country: string };
    expect(other.skills).toHaveLength(2);
    expect(other).toMatchObject({ url: "https://example.test/gone-too", country: "SE" });
  });

  test("mutations are refused cross-site and without a JSON content type", async () => {
    const cross = await gql(SAVE, {}, { origin: "https://evil.example" });
    expect(cross.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(cross.headers.get("set-cookie")).toBeNull();
    const opaque = await gql(SAVE, {}, { origin: "null" });
    expect(opaque.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const form = await handleGraphQL(
      new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ query: SAVE }).toString(),
      }),
    );
    expect(form.headers.get("set-cookie")).toBeNull();
    expect(await form.text()).toContain("FORBIDDEN");

    const get = await handleGraphQL(
      new Request(`${ENDPOINT}?query=${encodeURIComponent(SAVE)}`, {
        headers: { accept: "application/json" },
      }),
    );
    expect(get.status).toBe(405);
  });
});

describe("reports", () => {
  const CREATE = `mutation($skills: [String!]!) { createReport(skills: $skills) { id } }`;
  const READ = `query($id: ID!) { report(id: $id) {
    id createdAt version dataDate skills { slug name category ads }
    counts { scored unscored over short } totals { liveAds bySource { source ads } }
    histogram scores { have total } nextBest { slug name adsMoved totalGain basis } } }`;

  test("the server computes the report and it stays frozen", async () => {
    const created = await gql<{ createReport: { id: string } }>(CREATE, {
      skills: ["react", "react"],
    });
    expect(created.errors).toBeUndefined();
    const { id } = created.data.createReport;
    const before = await gql<{ report: Record<string, unknown> }>(READ, { id });
    expect(before.data.report).toMatchObject({
      version: 2,
      dataDate: "2026-12-20T01:00:00.000Z",
      skills: [{ slug: "react", ads: 20 }],
      counts: { scored: 20, unscored: 10, over: 0, short: 20 },
      totals: { liveAds: 30 },
      histogram: [0, 0, 10, 0, 0, 0, 10, 0, 0, 0],
      // typescript would move the ten react + typescript ads over the line, but they name two
      // skills, and advice counts only ads that name four or more (SPEC 11.4).
      nextBest: null,
    });
    const [row] = await getSql()<{ payload: string }[]>`
      select payload::text as payload from reports where id = ${id}`;
    const stored = reportPayloadV2Schema.parse(JSON.parse(row!.payload));
    expect(stored.region).toBe("worldwide");
    expect(Object.keys(stored.regions).sort()).toEqual([...REGIONS].sort());

    // gone from the live set, and then back
    await getSql()`create table gone as select * from live_ads where ad_id = 'platsbanken:00'`;
    await getSql()`delete from live_ads where ad_id in (select ad_id from gone)`;
    const after = await gql(READ, { id });
    await getSql()`insert into live_ads select * from gone`;
    await getSql()`drop table gone`;
    expect(after.data.report).toEqual(before.data.report);
    expect((await gql(READ, { id: "missing" })).data.report).toBeNull();
  });

  test("the next best skill counts an ad that names four skills", async () => {
    await insertAd({
      id: "four",
      source: "greenhouse",
      skills: { react: "required", typescript: "required", css: "preferred", html: "preferred" },
    });
    try {
      const created = await gql<{ createReport: { id: string } }>(CREATE, {
        skills: ["react", "css"],
      });
      const res = await gql<{ report: { nextBest: unknown } }>(READ, {
        id: created.data.createReport.id,
      });
      expect(res.data.report.nextBest).toMatchObject({
        slug: "typescript",
        adsMoved: 1,
        basis: "LINE",
      });
    } finally {
      await getSql()`delete from live_ads where ad_id = 'greenhouse:four'`;
      await getSql()`delete from ads where id = 'greenhouse:four'`;
    }
  });

  test("skills are validated", async () => {
    for (const skills of [[], ["no-such-skill"]]) {
      const res = await gql(CREATE, { skills });
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    }
  });

  test("10 new reports an hour per address", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2027-02-01T00:30:00Z"));
    const from = { "x-forwarded-for": "198.51.100.9", origin: "http://localhost:3203" };
    for (let i = 0; i < 10; i++) {
      expect((await gql(CREATE, { skills: ["go"] }, from)).errors).toBeUndefined();
    }
    const over = await gql(CREATE, { skills: ["go"] }, from);
    clock.mockRestore();
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("1800");
    expect(over.errors?.[0]?.extensions?.code).toBe("RATE_LIMITED");
  });
});

describe("regions", () => {
  test("region arguments answer for that region, and a job lists its places", async () => {
    const res = await gql<{
      stats: { liveAds: number };
      skills: { slug: string; ads: number }[];
      jobs: { totalCount: number; edges: { node: { locations: unknown[] } }[] };
      elsewhere: { totalCount: number };
    }>(`{
      stats(region: SWEDEN) { liveAds }
      skills(region: SWEDEN) { slug ads }
      jobs(filter: { region: SWEDEN }, sort: NEWEST, first: 1) {
        totalCount edges { node { locations { city country area url } } } }
      elsewhere: jobs(filter: { region: NORTH_AMERICA }, sort: NEWEST, first: 0) { totalCount }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data.stats.liveAds).toBe(10);
    expect(res.data.jobs.totalCount).toBe(10);
    expect(res.data.elsewhere.totalCount).toBe(0);
    expect(res.data.jobs.edges[0]!.node.locations).toEqual([
      {
        city: null,
        country: "SE",
        area: "EUROPE",
        url: expect.stringMatching(/^https:\/\/example\.test\//),
      },
    ]);
    expect(Math.max(...res.data.skills.map((s) => s.ads))).toBeLessThanOrEqual(10);
  });

  test("a report is made for a region and shows any other", async () => {
    const created = await gql<{ createReport: { id: string } }>(
      `mutation { createReport(skills: ["react"], region: SWEDEN) { id } }`,
    );
    expect(created.errors).toBeUndefined();
    const { id } = created.data.createReport;
    const res = await gql(
      `query($id: ID!) {
        own: report(id: $id) { region madeFor totals { liveAds } }
        all: report(id: $id, region: WORLDWIDE) { region madeFor totals { liveAds } } }`,
      { id },
    );
    expect(res.data).toEqual({
      own: { region: "SWEDEN", madeFor: "SWEDEN", totals: { liveAds: 10 } },
      all: { region: "WORLDWIDE", madeFor: "SWEDEN", totals: { liveAds: 30 } },
    });
  });
});

describe("trends", () => {
  test("gaps have no numbers", async () => {
    const res = await gql(
      `{ trends(skills: ["react"], from: "2026-01") { slug name points { month status ads totalAds rawAds share reason } } }`,
    );
    const gap = { status: "GAP", ads: null, totalAds: null, rawAds: null, share: null };
    expect(res.data.trends).toEqual([
      {
        slug: "react",
        name: "React",
        points: [
          {
            month: "2026-01",
            status: "OK",
            ads: 50,
            totalAds: 200,
            rawAds: 230,
            share: 0.25,
            reason: null,
          },
          { month: "2026-02", ...gap, reason: "no Data/IT ads in the source" },
          { month: "2026-03", ...gap, reason: "no aggregate for this month" },
          {
            month: "2026-04",
            status: "PARTIAL",
            ads: 0,
            totalAds: 100,
            rawAds: 100,
            share: 0,
            reason: 'sentences removed; 40 % of "usual"',
          },
        ],
      },
    ]);
  });

  test("csv has a header, a stable order, a status and empty values for gaps", async () => {
    const res = await getCsv(new Request("http://localhost/trends.csv?data=sweden"));
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="stackgap-trends.csv"',
    );
    expect((await res.text()).split("\r\n")).toEqual([
      "month,skill,status,ads,total_ads,raw_ads,share,reason",
      "2026-01,go,ok,0,200,230,0.000000,",
      "2026-01,react,ok,50,200,230,0.250000,",
      "2026-02,go,gap,,,,,no Data/IT ads in the source",
      "2026-02,react,gap,,,,,no Data/IT ads in the source",
      "2026-03,go,gap,,,,,no aggregate for this month",
      "2026-03,react,gap,,,,,no aggregate for this month",
      '2026-04,go,partial,10,100,100,0.100000,"sentences removed; 40 % of ""usual"""',
      '2026-04,react,partial,0,100,100,0.000000,"sentences removed; 40 % of ""usual"""',
      "",
    ]);
    const bad = await getCsv(new Request("http://localhost/trends.csv?data=sweden&skills=nope"));
    expect(bad.status).toBe(400);
  });
});

describe("field and metrics", () => {
  test("field payload follows the contract and answers 304 to its ETag", async () => {
    const res = await getField(new Request("http://localhost/api/field"));
    const payload = fieldPayloadSchema.parse(await res.json());
    expect(payload.ids).toHaveLength(30);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    const etag = res.headers.get("etag")!;
    for (const tag of [etag, `W/${etag}`]) {
      const again = await getField(
        new Request("http://localhost/api/field", { headers: { "if-none-match": tag } }),
      );
      expect(again.status).toBe(304);
    }
  });

  test("every metric runs", async () => {
    const values = Object.fromEntries(
      await Promise.all(
        // Those that need parameters are checked in src/lib/metrics/metrics.test.ts.
        METRICS.filter((m) => !m.params || m.params.safeParse({}).success).map(
          async (m) => [m.id, await runMetric(m.id)] as const,
        ),
      ),
    );
    expect(values).toMatchObject({
      "ads.live": 30,
      "ads.live.platsbanken": 20,
      "ads.scored": 20,
      "companies.live": 27,
      "boards.live": 2,
      "ingest.last": "2026-12-20T01:00:00Z",
      "trends.months": 2,
      "trends.ads": 300,
    });
  });
});
