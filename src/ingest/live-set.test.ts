import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { AdLocation, Workplace } from "../contract";
import type { Database } from "../db/client";
import { migrateDatabase } from "../db/migrate";
import * as schema from "../db/schema";
import { areaOfCountry } from "../lib/regions";
import { checkLiveSet, countRegions } from "./live-check";
import { refreshLiveSet } from "./live-set";

// A real, throwaway PostgreSQL database. All ads are made up for these tests.
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");
const name = `stackgap_livetest_${randomBytes(6).toString("hex")}`;
const url = new URL(baseUrl);
url.pathname = `/${name}`;
const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });
let sql: postgres.Sql;
// Drizzle changes how its client reads dates, so it gets one of its own.
let client: postgres.Sql;
let db: Database;

const UNTIL = new Date("2026-06-30T12:00:00Z");
const daysAgo = (days: number) => new Date(UNTIL.getTime() - days * 24 * 3600_000);

beforeAll(async () => {
  await admin.unsafe(`create database ${name}`);
  await migrateDatabase(url.href);
  sql = postgres(url.href, { max: 4, onnotice: () => {} });
  client = postgres(url.href, { max: 4, onnotice: () => {} });
  db = drizzle(client, { schema });
});
beforeEach(async () => {
  await sql`truncate ads, ad_skills, ingest_runs, live_ads, live_window cascade`;
  await sql`
    insert into ingest_runs (source, board, started_at, finished_at, status)
    values ('ashby', 'test', ${UNTIL}, ${UNTIL}, 'ok'),
      ('ashby', 'test', ${daysAgo(-9)}, ${daysAgo(-9)}, 'failed')`;
});
afterAll(async () => {
  await client?.end();
  await sql?.end();
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.end();
});

const place = (city: string | null, country: string | null): AdLocation => ({
  city,
  region: null,
  country,
  area: areaOfCountry(country),
});
const berlin = place("Berlin", "DE");
const london = place("London", "GB");
const stockholm = place("Stockholm", "SE");
const austin = place("Austin", "US");
const lima = place("Lima", "PE");

interface Spec {
  id: string;
  title?: string;
  company?: string;
  at?: AdLocation[];
  age?: number | null;
  workplace?: Workplace;
  source?: "ashby" | "greenhouse" | "lever";
  closed?: boolean;
}

async function store(specs: Spec[]) {
  const rows = specs.map((s) => {
    const source = s.source ?? "ashby";
    return {
      id: `${source}:${s.id}`,
      source,
      externalId: s.id,
      board: "test",
      title: s.title ?? `Engineer ${s.id}`,
      company: s.company ?? "Test Co",
      url: `https://example.test/${s.id}`,
      locations: s.at ?? [berlin],
      workplace: s.workplace ?? "onsite",
      publishedAt: s.age === null ? null : daysAgo(s.age ?? 1),
      closedAt: s.closed ? UNTIL : null,
      contentHash: "x",
      extractorVersion: 0,
    };
  });
  for (let i = 0; i < rows.length; i += 1000) {
    await db.insert(schema.ads).values(rows.slice(i, i + 1000));
  }
}
const live = () => sql`select ad_id, regions, workplace, copies from live_ads order by ad_id`;
const ids = async () => (await live()).map((r) => r.ad_id);
const window = async () =>
  (await sql`select days, since, until, ads from live_window where id = 1`)[0];

describe("the window", () => {
  test("holds open ads of the last 45 days before the newest ingest that did not fail", async () => {
    await store([
      { id: "new", age: 0 },
      { id: "edge", age: 45 },
      { id: "old", age: 45.001 },
      { id: "undated", age: null },
      { id: "closed", closed: true },
    ]);
    await refreshLiveSet(db);
    expect(await ids()).toEqual(["ashby:edge", "ashby:new"]);
    expect(await window()).toEqual({ days: 45, since: daysAgo(45), until: UNTIL, ads: 2 });
  });

  test("is shortened by whole weeks until the merged ads fit under the cap", async () => {
    await store([
      // One ad in two places: it counts once against the cap.
      { id: "a", title: "Same", age: 1 },
      { id: "b", title: "Same", at: [london], age: 2 },
      { id: "c", age: 20 },
      { id: "d", age: 30 },
      { id: "e", age: 40 },
    ]);
    await refreshLiveSet(db, { cap: 4 });
    expect((await window())!.days).toBe(45);
    await refreshLiveSet(db, { cap: 3 });
    expect(await window()).toMatchObject({ days: 38, ads: 3 });
    await refreshLiveSet(db, { cap: 2 });
    expect(await window()).toMatchObject({ days: 24, ads: 2 });
    expect(await ids()).toEqual(["ashby:a", "ashby:c"]);
  });

  test("caps at 8,000 ads, in a couple of seconds", async () => {
    await store(
      Array.from({ length: 8500 }, (_, i) => ({ id: String(i), age: i < 8000 ? 30 : 39 })),
    );
    const started = Date.now();
    await refreshLiveSet(db);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await window()).toMatchObject({ days: 38, ads: 8000 });
  });

  test("is empty before the first ingest", async () => {
    await store([{ id: "1" }]);
    await refreshLiveSet(db);
    await sql`delete from ingest_runs`;
    expect(await refreshLiveSet(db)).toBeNull();
    expect(await ids()).toEqual([]);
    expect(await window()).toBeUndefined();
  });
});

describe("merging", () => {
  test("one company and title in different places is one ad, newest first", async () => {
    await store([
      { id: "old", title: "Data  Engineer", company: "test co", at: [london], age: 9 },
      { id: "new", title: "data engineer", at: [berlin], age: 2 },
      { id: "se", title: "Data Engineer", at: [stockholm], age: 5, source: "lever" },
    ]);
    await refreshLiveSet(db);
    const [row] = await sql`select ad_id, copies, locations, regions from live_ads`;
    expect(row).toMatchObject({
      ad_id: "ashby:new",
      copies: 3,
      regions: ["europe", "sweden"],
    });
    expect(row!.locations).toEqual([
      { ...berlin, url: "https://example.test/new" },
      { ...stockholm, url: "https://example.test/se" },
      { ...london, url: "https://example.test/old" },
    ]);
  });

  test("the k-th openings of the places are merged, two in one place stay two", async () => {
    await store([
      { id: "b1", title: "Dev", age: 1 },
      { id: "b2", title: "Dev", age: 2 },
      { id: "b3", title: "Dev", age: 3 },
      { id: "l1", title: "Dev", at: [london], age: 4 },
      { id: "l2", title: "Dev", at: [london], age: 5 },
    ]);
    await refreshLiveSet(db);
    expect((await live()).map((r) => [r.ad_id, r.copies])).toEqual([
      ["ashby:b1", 2],
      ["ashby:b2", 2],
      ["ashby:b3", 1],
    ]);
  });

  test("ads that share one of their places are not merged, nor are other companies", async () => {
    await store([
      { id: "1", title: "Dev", at: [berlin, london] },
      { id: "2", title: "Dev", at: [london] },
      { id: "3", title: "Dev", company: "Other Co" },
      { id: "4", title: "Dev", at: [] },
      { id: "5", title: "Dev", at: [] },
    ]);
    await refreshLiveSet(db);
    // 2 repeats a place of 1. No stated place is a place of its own, so 4 and 5 are the two
    // openings there, and meet the two openings above.
    expect((await live()).map((r) => [r.ad_id, r.copies])).toEqual([
      ["ashby:1", 2],
      ["ashby:2", 2],
      ["ashby:3", 1],
    ]);
  });

  test("the merged ad is remote if any copy is", async () => {
    await store([
      { id: "1", title: "Dev", age: 1, workplace: "hybrid" },
      { id: "2", title: "Dev", age: 2, at: [austin], workplace: "remote" },
    ]);
    await refreshLiveSet(db);
    expect(await live()).toEqual([
      {
        ad_id: "ashby:1",
        workplace: "remote",
        copies: 2,
        regions: ["europe", "north-america", "remote"],
      },
    ]);
  });
});

describe("regions", () => {
  test("follow the places of the ad", async () => {
    await store([
      { id: "a", at: [austin, place(null, "IN")] },
      { id: "b", at: [lima] },
      { id: "c", at: [], workplace: "remote" },
      { id: "d", at: [{ city: null, region: null, country: null, area: "europe" }] },
      { id: "e", at: [] },
    ]);
    await refreshLiveSet(db);
    expect((await live()).map((r) => r.regions)).toEqual([
      ["asia-pacific", "north-america"],
      ["elsewhere"],
      ["remote", "unknown"],
      ["europe"],
      ["unknown"],
    ]);
  });
});

test("a rerun changes nothing", async () => {
  await store([
    { id: "1", title: "Dev" },
    { id: "2", title: "Dev", at: [london] },
    { id: "3", at: [austin], age: 44 },
  ]);
  await refreshLiveSet(db);
  const before = await sql`select * from live_ads order by ad_id`;
  const madeWith = await window();
  await refreshLiveSet(db);
  expect(await sql`select * from live_ads order by ad_id`).toEqual(before);
  expect(await window()).toEqual(madeWith);
});

test("verify:data sees a live set that is not what a fresh computation gives", async () => {
  await store([{ id: "1" }, { id: "2", at: [stockholm] }]);
  await refreshLiveSet(db);
  const clean = await checkLiveSet(db);
  expect(clean).toMatchObject({ violations: [], differing: 0 });
  expect(countRegions(clean.rows)).toMatchObject({
    europe: 2,
    sweden: 1,
    "europe-outside-sweden": 1,
    unknown: 0,
  });
  await sql`delete from live_ads where ad_id = 'ashby:2'`;
  expect((await checkLiveSet(db)).violations).toEqual(
    expect.arrayContaining([
      "live set differs from a fresh computation",
      "live_window counts another number of ads",
      "wrong count for region sweden",
    ]),
  );
});
