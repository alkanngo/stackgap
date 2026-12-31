import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { NormalizedAd, SourceFetchResult } from "../contract";
import type { Database } from "../db/client";
import { migrateDatabase } from "../db/migrate";
import * as schema from "../db/schema";
import { closeUnlisted, describeError, runIngest, type Job } from "./run";
import { hasContact, misplaced, scanForContacts } from "./verify";

// A real, throwaway PostgreSQL database. All ads are made up for these tests.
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
  await sql`truncate ads, ad_skills, ingest_runs cascade`;
});
afterAll(async () => {
  await sql?.end();
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.end();
});

const ad = (id: string, text = "Requirements\n- Java\n- Docker"): NormalizedAd => ({
  source: "ashby",
  externalId: id,
  board: "test",
  title: `Test engineer ${id}`,
  company: "Test Co",
  city: null,
  region: null,
  country: "ES",
  locations: [{ city: null, region: null, country: "ES", area: "europe" }],
  workplace: "remote",
  language: "en",
  url: `https://example.test/${id}`,
  publishedAt: "2026-01-01T00:00:00Z",
  text,
});

const job = (ads: NormalizedAd[], over: Partial<SourceFetchResult> = {}): Job => ({
  source: "ashby",
  board: "test",
  fetch: async () => ({
    source: "ashby",
    board: "test",
    ads,
    apiTotal: null,
    fetched: ads.length,
    complete: true,
    ...over,
  }),
});
const run = async (ads: NormalizedAd[], over?: Partial<SourceFetchResult>) =>
  (await runIngest(db, [job(ads, over)]))[0]!;
const liveIds = async () =>
  (await sql`select external_id from ads where closed_at is null order by 1`).map(
    (r) => r.external_id,
  );
const all = ["1", "2", "3", "4"].map((id) => ad(id));

describe("ingest run", () => {
  test("stores metadata and skills, never the text", async () => {
    expect(await run([ad("1", "Requirements\n- Java\nA unique marker sentence.")])).toMatchObject({
      status: "ok",
      inserted: 1,
      fetched: 1,
    });
    const skills = await sql`select skill_slug, requirement, snippet from ad_skills`;
    expect(skills).toEqual([{ skill_slug: "java", requirement: "required", snippet: "Java" }]);
    const [row] = await sql`select row_to_json(a)::text as json from ads a`;
    expect(row!.json).not.toContain("unique marker");
    const [runRow] = await sql`select status, inserted from ingest_runs`;
    expect(runRow).toEqual({ status: "ok", inserted: 1 });
  });

  test("a rerun of unchanged ads inserts and updates nothing", async () => {
    await run(all);
    expect(await run(all)).toMatchObject({ inserted: 0, updated: 0, closed: 0, status: "ok" });
    const [n] = await sql`select count(*)::int as ads from ads`;
    expect(n!.ads).toBe(4);
  });

  test("a changed ad is updated in place with its skills replaced", async () => {
    await run(all);
    const [before] = await sql`select first_seen_at from ads where external_id = '1'`;
    expect(await run([ad("1", "We use Python."), ...all.slice(1)])).toMatchObject({
      inserted: 0,
      updated: 1,
    });
    const skills = await sql`select skill_slug from ad_skills where ad_id = 'ashby:1'`;
    expect(skills.map((s) => s.skill_slug)).toEqual(["python"]);
    const [after] = await sql`select first_seen_at from ads where external_id = '1'`;
    expect(after).toEqual(before);
  });

  test("closes ads missing from a complete fetch and reopens returning ones", async () => {
    await run(all);
    expect(await run(all.slice(0, 3))).toMatchObject({ closed: 1, status: "ok" });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    expect(await run(all)).toMatchObject({ inserted: 0, updated: 1, closed: 0 });
    expect(await liveIds()).toEqual(["1", "2", "3", "4"]);
  });

  test("closes nothing after an incomplete, small or failed fetch", async () => {
    await run(all);
    expect(await run(all.slice(0, 3), { complete: false })).toMatchObject({
      closed: 0,
      status: "partial",
    });
    await run(all);
    expect(await run([all[0]!])).toMatchObject({ closed: 0, status: "partial" });
    const [failed] = await runIngest(db, [
      { source: "ashby", board: "test", fetch: async () => Promise.reject(new Error("boom")) },
    ]);
    expect(failed).toMatchObject({ status: "failed", closed: 0, error: "Error: boom" });
    expect(await liveIds()).toHaveLength(4);
  });

  test("a shrink that persists is believed the second time", async () => {
    await run(all);
    await run([all[0]!]);
    expect(await run([all[0]!])).toMatchObject({ closed: 3, status: "ok" });
  });

  test("one failing source does not stop the others", async () => {
    const results = await runIngest(db, [
      { source: "ashby", board: "down", fetch: async () => Promise.reject(new Error("down")) },
      job(all),
    ]);
    expect(results.map((r) => r.status)).toEqual(["failed", "ok"]);
    expect(await liveIds()).toHaveLength(4);
  });

  test("closes the ads of a board that is no longer listed", async () => {
    await run(all);
    expect(await closeUnlisted(db, [{ source: "ashby", board: "test" }])).toEqual([]);
    const closed = await closeUnlisted(db, [{ source: "ashby", board: "other" }]);
    expect(closed).toMatchObject([{ board: "test", closed: 4, status: "ok" }]);
    expect(await liveIds()).toEqual([]);
    // Listed again, the ads reopen.
    expect(await run(all)).toMatchObject({ inserted: 0, updated: 4, status: "ok" });
  });

  test("city and country must agree", async () => {
    await run(all);
    const place = (id: string, city: string, country: string, area = "europe") => sql`
      update ads set city = ${city}, country = ${country},
        locations = ${JSON.stringify([{ city, region: null, country, area }])}::text::jsonb
      where external_id = ${id}`;
    await place("1", "Berlin", "ES");
    await place("2", "Madrid", "ES");
    // A namesake of a known city, stated as such, is not a mistake.
    await place("3", "London", "CA", "north-america");
    await place("4", "Madrid", "ES", "asia-pacific");
    expect(await misplaced(sql)).toEqual(
      expect.arrayContaining([
        { city: "Berlin", country: "ES", area: "europe", ads: 1 },
        { city: "Madrid", country: "ES", area: "asia-pacific", ads: 1 },
      ]),
    );
    expect(await misplaced(sql)).toHaveLength(2);
  });

  test("identical descriptions get one fingerprint", async () => {
    const long = `Requirements\n- Java\n${"We build things together. ".repeat(20)}`;
    await run([
      ad("1", long),
      ad("2", long.replace("- Java", "*   JAVA!")),
      ad("3", `${long} Extra line.`),
      ad("4", "Too short."),
    ]);
    const rows = await sql`select text_hash from ads order by external_id`;
    const hashes = rows.map((r) => r.text_hash as string | null);
    expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(hashes[1]).toBe(hashes[0]);
    expect(hashes[2]).not.toBe(hashes[0]);
    expect(hashes[3]).toBeNull();
  });

  test("error messages never quote query parameters", () => {
    const error = new Error("Failed query: insert ... params: secret ad text");
    expect(describeError(error)).not.toContain("secret");
  });

  test("the contact scan passes over posting numbers in id columns only", async () => {
    await run([{ ...ad("9000000001"), title: "Test engineer" }]);
    expect((await scanForContacts(sql)).violations).toEqual({});
    await sql`update ads set title = '9000000001'`;
    expect((await scanForContacts(sql)).violations).toEqual({ "ads.title": 1 });
  });

  test("the contact scan passes over ad ids in a report, and nothing else there", async () => {
    const stored = async (payload: object) => {
      await sql`delete from reports`;
      await sql`
        insert into reports (id, payload) values ('r', ${JSON.stringify(payload)}::text::jsonb)`;
      return (await scanForContacts(sql)).violations;
    };
    for (const id of ["9000000001", "greenhouse:9000000001"]) {
      expect(await stored({ named: { matches: [{ id }] } })).toEqual({});
    }
    for (const payload of [
      { named: { matches: [{ title: "9000000001" }] } },
      { named: { matches: [{ id: "call 9000000001" }] } },
      { named: { matches: [{ id: "someone@example.test" }] } },
    ]) {
      expect(await stored(payload)).toEqual({ "reports.payload": 1 });
    }
    await sql`delete from reports`;
  });

  test("the contact scan reads every text column", async () => {
    await run(all);
    expect((await scanForContacts(sql)).violations).toEqual({});
    await sql`update ads set title = 'Ring 070-000 00 00' where external_id = '1'`;
    await sql`update ad_skills set snippet = 'test (at) example.se' where ad_id = 'ashby:2'`;
    expect((await scanForContacts(sql)).violations).toEqual({
      "ads.title": 1,
      "ad_skills.snippet": 2,
    });
    expect(hasContact("https://example.test/a0b46de3-0617-4100-8623-012345678901")).toBe(false);
  });
});
