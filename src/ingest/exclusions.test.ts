import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { NormalizedAd, Source } from "../contract";
import type { Database } from "../db/client";
import { migrateDatabase } from "../db/migrate";
import * as schema from "../db/schema";
import { companyKey, EXCLUSIONS, exclusionsSchema, isExcluded, type Exclusion } from "./exclusions";
import { runIngest, type Job } from "./run";

// A real, throwaway PostgreSQL database. All ads and reports are made up for these tests.
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");
const name = `stackgap_ingesttest_${randomBytes(6).toString("hex")}`;
const url = new URL(baseUrl);
url.pathname = `/${name}`;
const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });
let sql: postgres.Sql;
let db: Database;

beforeAll(async () => {
  await admin.unsafe(`create database ${name}`);
  await migrateDatabase(url.href);
  sql = postgres(url.href, { max: 4, onnotice: () => {} });
  db = drizzle(sql, { schema });
});
beforeEach(async () => {
  await sql`truncate ads, ad_skills, ingest_runs, saved_ads, reports cascade`;
});
afterAll(async () => {
  await sql?.end();
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.end();
});

const ad = (source: Source, board: string, id: string, company: string): NormalizedAd => ({
  source,
  externalId: id,
  board,
  title: `Test engineer ${id}`,
  company,
  city: null,
  region: null,
  country: "ES",
  locations: [{ city: null, region: null, country: "ES", area: "europe" }],
  workplace: "remote",
  language: "en",
  url: `https://example.test/${id}`,
  publishedAt: "2026-01-01T00:00:00Z",
  text: "Requirements\n- Java",
});

const ADS = [
  ad("ashby", "meta", "1", "Meta"),
  ad("ashby", "meta", "2", "Meta"),
  ad("greenhouse", "metabase", "3", "Metabase"),
  ad("platsbanken", "platsbanken", "4", "META Aktiebolag"),
  ad("platsbanken", "platsbanken", "5", "Other AB"),
];

let read: string[] = [];
const jobs = (all: NormalizedAd[]): Job[] =>
  ["ashby/meta", "greenhouse/metabase", "platsbanken/platsbanken"].map((key) => {
    const [source, board] = key.split("/") as [Source, string];
    const mine = all.filter((a) => a.source === source && a.board === board);
    return {
      source,
      board,
      company: source === "platsbanken" ? undefined : mine[0]?.company,
      fetch: async () => {
        read.push(key);
        return {
          source,
          board,
          ads: mine,
          apiTotal: null,
          fetched: mine.length,
          complete: true,
        };
      },
    };
  });
const ingest = (exclusions: Exclusion[]) => {
  read = [];
  return runIngest(db, jobs(ADS), { exclusions });
};
const stored = async () =>
  (await sql`select external_id from ads order by 1`).map((r) => r.external_id);
const when = { date: "2026-12-31", issue: 7 };

const named = () => ({
  matches: ADS.map((a) => ({
    id: `${a.source}:${a.externalId}`,
    title: a.title,
    company: a.company,
  })),
  closest: [{ id: "ashby:1", title: "Test engineer 1", company: "Meta" }],
  next: [],
});
const addReports = async () => {
  for (const [id, payload] of [
    ["v1", { version: 1, named: named() }],
    ["v2", { version: 2, named: { worldwide: named(), europe: named() } }],
    ["old", { version: 1 }],
  ] as const) {
    await sql`insert into reports (id, payload) values (${id}, ${JSON.stringify(payload)}::text::jsonb)`;
  }
};
const report = async (id: string) => {
  const [row] = await sql`select payload::text as json from reports where id = ${id}`;
  return JSON.parse(row!.json as string);
};

describe("company names", () => {
  test("are compared without case, spacing and legal form", () => {
    for (const other of ["meta", "META AB", "Meta, Inc.", "Meta Ltd", "me ta", "AB Meta"]) {
      expect(companyKey(other)).toBe(companyKey("Meta"));
    }
    expect(companyKey("Meta Platforms Sweden AB (publ)")).toBe(companyKey("metaplatforms sweden"));
    expect(companyKey("Acme Co., Ltd.")).toBe("acme");
    expect(companyKey("Meta")).not.toBe(companyKey("Metabase"));
    expect(companyKey("AB")).toBe("ab");
  });
});

describe("the exclusion list", () => {
  test("is empty for now and refuses entries it does not understand", () => {
    expect(EXCLUSIONS).toEqual([]);
    for (const bad of [
      [{ company: "X" }],
      [{ company: "X", ...when, note: "who asked" }],
      [{ source: "ashby", ...when }],
      [{ source: "monster", board: "x", ...when }],
    ]) {
      expect(() => exclusionsSchema.parse(bad)).toThrow();
    }
  });

  test("an excluded board is not read, and its stored ads are deleted", async () => {
    await ingest([]);
    await sql`update ads set closed_at = now() where external_id = '2'`;
    await ingest([{ source: "ashby", board: "meta", ...when }]);
    expect(read).toEqual(["greenhouse/metabase", "platsbanken/platsbanken"]);
    expect(await stored()).toEqual(["3", "4", "5"]);
  });

  test("a company goes from every source, but not one with a longer name", async () => {
    await ingest([]);
    await sql`
      insert into saved_ads (visitor_id, ad_id)
      select gen_random_uuid(), id from ads`;
    await sql`
      insert into live_ads (ad_id, locations, regions, workplace, copies)
      select id, locations, '{}', workplace, 1 from ads`;
    await ingest([{ company: "Meta", ...when }]);
    expect(read).toEqual(["greenhouse/metabase", "platsbanken/platsbanken"]);
    expect(await stored()).toEqual(["3", "5"]);
    for (const table of ["ad_skills", "saved_ads", "live_ads"]) {
      const rows = await sql`select distinct ad_id from ${sql(table)} order by 1`;
      expect(rows.map((r) => r.ad_id)).toEqual(["greenhouse:3", "platsbanken:5"]);
    }
  });

  test("one ad goes, by id or by link", async () => {
    await ingest([]);
    await ingest([
      { ad: "ashby:1", ...when },
      { ad: "https://example.test/5/", ...when },
    ]);
    expect(await stored()).toEqual(["2", "3", "4"]);
    // It does not come back.
    expect(await ingest([{ ad: "ashby:1", ...when }])).toHaveLength(3);
    expect(await stored()).toEqual(["2", "3", "4", "5"]);
  });

  test("takes the ads out of stored reports of both versions", async () => {
    await ingest([]);
    await addReports();
    await ingest([{ company: "Meta", ...when }]);
    const one = await report("v1");
    const two = await report("v2");
    for (const set of [one.named, two.named.worldwide, two.named.europe]) {
      expect(set.matches.map((m: { id: string }) => m.id)).toEqual([
        "greenhouse:3",
        "platsbanken:5",
      ]);
      expect(set.closest).toEqual([]);
      expect(set.withdrawn).toBe(true);
    }
    expect(JSON.stringify([one, two])).not.toMatch(/Test engineer [124]|"Meta"|META/);
    expect(await report("old")).toEqual({ version: 1 });
  });

  test("a report of an excluded board loses its names too", async () => {
    await ingest([]);
    await addReports();
    await ingest([{ source: "ashby", board: "meta", ...when }]);
    const one = await report("v1");
    expect(one.named.matches.map((m: { id: string }) => m.id)).toEqual([
      "greenhouse:3",
      "platsbanken:4",
      "platsbanken:5",
    ]);
  });

  test("a failed clean-up deletes nothing", async () => {
    await ingest([]);
    // A report of an unknown shape makes the transaction fail after the ads were deleted.
    await sql`insert into reports (id, payload) values ('bad', '{"version": 2, "named": {"a": {"matches": 1}}}')`;
    await expect(ingest([{ company: "Meta", ...when }])).rejects.toThrow();
    expect(await stored()).toHaveLength(5);
    expect(read).toEqual([]);
  });
});

describe("how a request may name an ad", () => {
  test("by encoded id, by the site's address, or by a link with a tracking query", async () => {
    await ingest([]);
    await ingest([
      { ad: "ashby%3A1", ...when },
      { ad: "https://stackgap.test/jobs/ashby%3A2?ref=mail#top", ...when },
      { ad: "https://example.test/3?utm_source=x&gh_src=y", ...when },
    ]);
    expect(await stored()).toEqual(["4", "5"]);
  });

  test("a link keeps the query that names the ad", () => {
    const entry = (ad: string) => [{ ad, ...when }];
    const url = "https://example.test/careers?gh_jid=2";
    expect(isExcluded(entry(`${url}&utm_medium=x`), { url })).toBe(true);
    expect(isExcluded(entry("https://example.test/careers?gh_jid=3"), { url })).toBe(false);
    expect(isExcluded(entry("https://example.test/careers"), { url })).toBe(false);
  });

  test("an entry that matches nothing is named in the log", async () => {
    const lines: string[] = [];
    const note = (line: string) => void lines.push(line);
    const exclusions: Exclusion[] = [
      { company: "Meta", ...when },
      { ad: "platsbanken:5", ...when },
      { source: "ashby", board: "mtea", date: "2026-12-31", issue: 8 },
      { ad: "https://example.test/nothing", date: "2026-12-31", issue: 9 },
    ];
    await runIngest(db, jobs(ADS), { exclusions, note });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('"issue":8');
    expect(lines[1]).toContain("https://example.test/nothing");
  });
});
