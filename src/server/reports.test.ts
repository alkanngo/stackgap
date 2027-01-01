/** A report is frozen: what was stored is what is read, whatever happens to the ads after. */
import { afterAll, beforeAll, expect, test } from "vitest";
import { getDb, getSql } from "@/db/client";
import { purgeExcluded } from "@/ingest/exclusions";
import { createReport, findReport } from "./reports";
import { createTestDatabase, insertAd } from "./testing";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase();
  await insertAd({
    id: "full",
    title: "Test full match",
    skills: { react: "required", css: "preferred" },
  });
  await insertAd({
    id: "near",
    title: "Test near",
    // four skills: advice counts no ad that names fewer (SPEC 11.4)
    skills: { react: "required", typescript: "required", css: "preferred", html: "preferred" },
  });
});
afterAll(() => database.drop());

test("names the matching ads and next skills, and keeps them after a new ingest", async () => {
  const { id } = await createReport(["react", "css"]);
  const before = (await findReport(id))!;
  expect(before.named!.matches).toMatchObject([{ title: "Test full match", percent: 100 }]);
  expect(before.named!.next).toMatchObject([{ slug: "typescript", adsMoved: 1 }]);
  expect(before.named!.groups).toEqual({ one: 1, two: 0, more: 0 });

  await getSql()`update ads set closed_at = now(), title = 'Test renamed'`;
  await getSql()`delete from live_ads`;
  await insertAd({ id: "later", skills: { react: "required", css: "required" } });
  expect(await findReport(id)).toEqual(before);
});

test("with no match at all it keeps the closest ads, and what each still asks for", async () => {
  const none = await createReport(["css"]);
  expect(none.payload.counts.over).toBe(0);
  expect(none.named!.closest!.length).toBeGreaterThan(0);
  expect(none.named!.closest![0]).toMatchObject({ held: 1, skills: 2, missing: ["React"] });
  expect((await findReport(none.id))!.named).toEqual(none.named);
  // with a match there is nothing to stand in for
  expect((await createReport(["react", "css"])).named!.closest).toBeUndefined();
});

test("a report stored without names still opens and claims none", async () => {
  const { id, payload } = await createReport(["react"]);
  await getSql()`update reports set payload = payload - 'named' where id = ${id}`;
  expect(await findReport(id)).toMatchObject({ payload, named: null });
});

test("closest ads each name a skill of the stack, and pairs are kept when singles move few", async () => {
  await insertAd({ id: "one-away", skills: { go: "required", sql: "required" } });
  await insertAd({
    id: "foreign",
    title: "Test foreign",
    skills: { java: "required", sql: "required" },
  });
  for (const id of ["two-away", "two-away-too"]) {
    await insertAd({
      id,
      skills: { css: "preferred", go: "required", java: "required", python: "preferred" },
    });
  }
  const { named, id } = await createReport(["css"]);
  expect(named!.closest!.map((ad) => ad.held)).not.toContain(0);
  expect(named!.pairs!.length).toBeGreaterThan(0);
  expect((await findReport(id))!.named!.pairs).toEqual(named!.pairs);
});

test("of two openings equally close, the newer is named, as on the front page", async () => {
  const skills = { kotlin: "required", scala: "required" } as const;
  for (const [id, publishedAt] of [
    ["opening-a", "2026-01-01T00:00:00Z"],
    ["opening-b", "2026-02-01T00:00:00Z"],
  ] as const) {
    await insertAd({ id, title: "Test opening", skills, publishedAt });
  }
  const { named } = await createReport(["kotlin"]);
  expect(named!.closest!.map((ad) => ad.id)).toEqual([expect.stringContaining("opening-b")]);
});

test("a version 1 report opens as before: one set of numbers, no selector", async () => {
  const made = await createReport(["react"]);
  const v1 = { ...made.payload, version: 1, named: made.named };
  await getSql()`
    insert into reports (id, payload) values ('version-one', ${JSON.stringify(v1)}::text::jsonb)`;
  // whatever region the address asks for
  expect(await findReport("version-one", "europe")).toMatchObject({
    region: "worldwide",
    madeFor: "worldwide",
    regions: null,
    payload: { version: 1, counts: made.payload.counts },
    // as JSON keeps it: a key with no value is not stored
    named: JSON.parse(JSON.stringify(made.named)),
  });
});

test("a report whose ad was excluded still opens, without that name", async () => {
  await insertAd({
    id: "leaving",
    title: "Test leaving",
    skills: { erlang: "required", elixir: "required" },
  });
  const { id, payload } = await createReport(["erlang", "elixir"]);
  expect((await findReport(id))!.named!.matches.map((ad) => ad.id)).toEqual([
    "platsbanken:leaving",
  ]);
  await purgeExcluded(getDb(), [{ ad: "platsbanken:leaving", date: "2026-12-31", issue: 7 }]);
  expect(await findReport(id)).toMatchObject({
    payload,
    named: { matches: [], withdrawn: true },
  });
});

test("a company board's ad that has closed or gone is not named; Platsbanken's still is", async () => {
  const skills = { ruby: "required", php: "required" } as const;
  const board = await insertAd({ id: "shut", source: "ashby", country: "SE", skills });
  const lost = await insertAd({ id: "lost", source: "lever", company: "Lost", skills });
  const kept = await insertAd({ id: "stays", company: "Kept", skills });
  const near = await insertAd({
    id: "shut-near",
    source: "greenhouse",
    skills: { haskell: "required", clojure: "required" },
  });
  const made = await createReport(["ruby", "php"]);
  const short = await createReport(["haskell"]);
  const names = async (id: string, region?: "sweden") =>
    (await findReport(id, region))!.named!.matches.map((ad) => ad.id).sort();
  const all = [board, lost, kept].sort();
  expect(await names(made.id)).toEqual(all);
  const v1 = { ...made.payload, version: 1, named: made.named };
  await getSql()`
    insert into reports (id, payload) values ('version-one-board', ${JSON.stringify(v1)}::text::jsonb)`;
  const stored = () => getSql()`select payload from reports where id = ${made.id}`;
  const before = await stored();

  await getSql()`update ads set closed_at = now() where id in (${board}, ${kept}, ${near})`;
  await getSql()`delete from ads where id = ${lost}`;
  for (const id of [made.id, "version-one-board"]) {
    expect(await names(id)).toEqual([kept]);
  }
  expect((await findReport(made.id, "sweden"))!.named).toMatchObject({
    matches: [],
    withdrawn: true,
  });
  expect((await findReport(short.id))!.named).toMatchObject({ closest: [], withdrawn: true });
  expect((await findReport(made.id))!.payload).toEqual(made.payload);
  expect(await stored()).toEqual(before);

  // Open again at the source: named again.
  await getSql()`update ads set closed_at = null where id = ${board}`;
  expect(await names(made.id)).toEqual([board, kept].sort());
});
