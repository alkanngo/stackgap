import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { NormalizedAd, SourceFetchResult } from "../contract";
import type { Database } from "../db/client";
import { migrateDatabase } from "../db/migrate";
import * as schema from "../db/schema";
import { EXTRACTOR_VERSION } from "../lib/extract";
import { fetchAshby } from "./ashby";
import { HttpError } from "./http";
import { fetchPlatsbanken } from "./platsbanken";
import { closeUnlisted, describeError, runIngest, streamSince, type Job } from "./run";
import { hit, removal, source } from "./platsbanken.fixtures";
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

  test("closes nothing after an incomplete or failed fetch", async () => {
    await run(all);
    expect(await run(all.slice(0, 3), { complete: false })).toMatchObject({
      closed: 0,
      status: "partial",
    });
    await run(all);
    for (const error of [new Error("boom"), new HttpError(500, "https://x.test/a")]) {
      const [failed] = await runIngest(db, [
        { source: "ashby", board: "test", fetch: async () => Promise.reject(error) },
      ]);
      expect(failed).toMatchObject({ status: "failed", closed: 0 });
    }
    expect(await liveIds()).toHaveLength(4);
  });

  test("trusts a complete board answer of any size, also an empty one", async () => {
    await run(all);
    expect(await run([all[0]!])).toMatchObject({ closed: 3, status: "ok" });
    expect(await liveIds()).toEqual(["1"]);
    expect(await run([])).toMatchObject({ closed: 1, status: "ok" });
    expect(await liveIds()).toEqual([]);
  });

  test("closes the ads of a board that answers 404", async () => {
    await run(all);
    const [gone] = await runIngest(db, [
      {
        source: "ashby",
        board: "test",
        fetch: async () => Promise.reject(new HttpError(404, "https://x.test/a")),
      },
    ]);
    expect(gone).toMatchObject({ status: "partial", closed: 4 });
    expect(gone!.error).toContain("404");
    expect(await liveIds()).toEqual([]);
  });

  test("closes an ad that its board no longer lists", async () => {
    const board = { source: "ashby" as const, token: "test", company: "Test Co" };
    const listed = (isListed: boolean) => ({
      jobs: [
        {
          id: "a",
          title: "Software Engineer",
          jobUrl: "https://example.test/a",
          isListed,
          descriptionPlain: "Requirements\n- Java",
        },
      ],
    });
    const read = (isListed: boolean): Job => ({
      source: "ashby",
      board: "test",
      fetch: () => fetchAshby(async () => listed(isListed), board),
    });
    await runIngest(db, [read(true)]);
    expect(await liveIds()).toEqual(["a"]);
    expect((await runIngest(db, [read(false)]))[0]).toMatchObject({ closed: 1 });
    expect(await liveIds()).toEqual([]);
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

describe("platsbanken runs", () => {
  /** A run as the ingest makes it: the stream since the last run, or a first load. */
  const load = async (api: ReturnType<typeof source>, full = false) =>
    (
      await runIngest(db, [
        {
          source: "platsbanken",
          board: "platsbanken",
          fetch: async () =>
            fetchPlatsbanken(api.open, {
              since: full ? undefined : await streamSince(db),
            }),
        },
      ])
    )[0]!;
  const first = () => source({ snapshot: [hit("1"), hit("2"), hit("3")], stream: [] as object[] });
  const seenAt = async () =>
    (await sql`select external_id, last_seen_at from ads order by 1`).map((r) => r.last_seen_at);

  test("a stream closes only what the source removed, and keeps the rest", async () => {
    expect(await load(first())).toMatchObject({ status: "ok", inserted: 3 });
    const before = await seenAt();
    const api = source({ stream: [removal("2"), hit("4")] });
    expect(await load(api)).toMatchObject({ status: "ok", inserted: 1, closed: 1, fetched: 2 });
    expect(api.asked).toHaveLength(1);
    expect(api.asked[0]).toContain("/v2/stream?updated-after=");
    expect(await liveIds()).toEqual(["1", "3", "4"]);
    const after = await seenAt();
    // The untouched ads were seen too; the removed one was not.
    expect(after[0]! > before[0]!).toBe(true);
    expect(after[1]).toEqual(before[1]);
  });

  test("an ad published again opens again, and a changed one is updated", async () => {
    await load(first());
    await load(source({ stream: [removal("2")] }));
    expect(await load(source({ stream: [hit("2")] }))).toMatchObject({ updated: 1, closed: 0 });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    const changed = hit("1", { headline: "Senior Developer" });
    expect(await load(source({ stream: [changed] }))).toMatchObject({ updated: 1, inserted: 0 });
    const [row] = await sql`select title from ads where external_id = '1'`;
    expect(row!.title).toBe("Senior Developer");
    // The overlap reads the same events again: nothing changes.
    expect(await load(source({ stream: [changed] }))).toMatchObject({ updated: 0, inserted: 0 });
  });

  test("a cut stream changes nothing and does not move the starting point", async () => {
    await load(first());
    const since = await streamSince(db);
    const cut = source({ stream: [removal("1"), removal("2")], cutStream: true });
    expect(await load(cut)).toMatchObject({ status: "failed", closed: 0 });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    expect(await streamSince(db)).toBe(since);
  });

  test("a cut snapshot closes nothing by itself", async () => {
    await load(first());
    const api = source({
      snapshot: [hit("1")],
      cutSnapshot: true,
      stream: [hit("1"), hit("2"), hit("3")],
    });
    expect(await load(api, true)).toMatchObject({ status: "partial", closed: 0 });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    const both = source({ cutSnapshot: true, cutStream: true, snapshot: [], stream: [] });
    expect(await load(both, true)).toMatchObject({ status: "failed", closed: 0 });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
  });

  test("a first load much smaller than the open set closes nothing", async () => {
    await load(first());
    const since = await streamSince(db);
    expect(await load(source({ snapshot: [hit("1")], stream: [] }), true)).toMatchObject({
      status: "partial",
      closed: 0,
    });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    expect(await streamSince(db)).toBe(since);
  });

  test("a first load is due without a recent run, a recent first load or current skills", async () => {
    expect(await streamSince(db)).toBeUndefined();
    await load(first());
    const [row] = await sql`select started_at from ingest_runs`;
    const started = new Date(row!.started_at as string).getTime();
    expect(await streamSince(db)).toBe(started);
    const day = 24 * 3600_000;
    expect(await streamSince(db, started + 29 * day)).toBe(started);
    expect(await streamSince(db, started + 31 * day)).toBeUndefined();
    await sql`update ads set extractor_version = ${EXTRACTOR_VERSION - 1} where external_id = '1'`;
    expect(await streamSince(db)).toBeUndefined();
  });
});

describe("invalid ads", () => {
  const board = { source: "ashby" as const, token: "test", company: "Test Co" };
  const item = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    title: "Software Engineer",
    jobUrl: `https://example.test/${id}`,
    descriptionPlain: "Requirements\n- Java",
    ...over,
  });
  const listed = (jobs: object[]) =>
    runIngest(db, [
      { source: "ashby", board: "test", fetch: () => fetchAshby(async () => ({ jobs }), board) },
    ]).then((r) => r[0]!);

  test("keeps the ad it cannot read and closes the others as usual", async () => {
    await listed([item("1"), item("2"), item("3")]);
    // "2" cannot be parsed, "9" has no usable link; "3" is gone.
    const result = await listed([
      item("1"),
      item("2", { title: null }),
      item("9", { jobUrl: "nowhere" }),
    ]);
    expect(result).toMatchObject({ status: "partial", inserted: 0, closed: 1 });
    expect(result.error).toContain("2 invalid");
    expect(await liveIds()).toEqual(["1", "2"]);
  });

  test("closes nothing when an ad has no readable id", async () => {
    await listed([item("1"), item("2")]);
    expect(await listed([item("1"), { title: "Software Engineer" }])).toMatchObject({
      status: "partial",
      closed: 0,
    });
    expect(await liveIds()).toEqual(["1", "2"]);
  });

  test("fails the run when more than 5 and more than 5 % are invalid", async () => {
    await listed([item("old")]);
    const broken = (n: number) => Array.from({ length: n }, (_, i) => item(`b${i}`, { title: 1 }));
    const good = (n: number) => Array.from({ length: n }, (_, i) => item(`g${i}`));
    expect(await listed([...good(4), ...broken(6)])).toMatchObject({
      status: "failed",
      inserted: 0,
      closed: 0,
    });
    expect(await liveIds()).toEqual(["old"]);
    // 5 are never too many, and 6 of 126 are under 5 %.
    expect(await listed([item("old"), ...broken(5)])).toMatchObject({ status: "partial" });
    expect(await listed([...good(120), ...broken(6)])).toMatchObject({ status: "partial" });
  });
});

describe("invalid platsbanken events", () => {
  const load = async (api: ReturnType<typeof source>, full = false) =>
    (
      await runIngest(db, [
        {
          source: "platsbanken",
          board: "platsbanken",
          fetch: async () =>
            fetchPlatsbanken(api.open, { since: full ? undefined : await streamSince(db) }),
        },
      ])
    )[0]!;
  const first = () => source({ snapshot: [hit("1"), hit("2"), hit("3")], stream: [] });

  test("are skipped, and the run still moves the starting point", async () => {
    await load(first());
    const since = await streamSince(db);
    const api = source({ stream: [hit("1", { headline: null }), removal("2"), hit("4")] });
    const result = await load(api);
    expect(result).toMatchObject({ status: "partial", inserted: 1, closed: 1 });
    expect(result.error).toContain("1 invalid");
    expect(await liveIds()).toEqual(["1", "3", "4"]);
    expect(await streamSince(db)).toBeGreaterThan(since!);
  });

  test("in a first load keep their stored ad and let the others close", async () => {
    await load(first());
    const api = source({ snapshot: [hit("1", { headline: null }), hit("2")], stream: [] });
    expect(await load(api, true)).toMatchObject({ status: "partial", closed: 1 });
    expect(api.asked).toHaveLength(2);
    expect(await liveIds()).toEqual(["1", "2"]);
  });

  test("without an id fail the run, and so do too many", async () => {
    await load(first());
    const since = await streamSince(db);
    const noId = { ...hit("9"), id: null };
    expect(await load(source({ stream: [removal("1"), noId] }))).toMatchObject({
      status: "failed",
    });
    expect(await load(source({ snapshot: [noId], stream: [hit("1")] }), true)).toMatchObject({
      status: "failed",
    });
    const many = Array.from({ length: 6 }, (_, i) => hit(`b${i}`, { headline: null }));
    expect(await load(source({ stream: [removal("1"), ...many] }))).toMatchObject({
      status: "failed",
    });
    expect(await liveIds()).toEqual(["1", "2", "3"]);
    expect(await streamSince(db)).toBe(since);
  });
});
