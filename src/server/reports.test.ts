/** A report is frozen: what was stored is what is read, whatever happens to the ads after. */
import { afterAll, beforeAll, expect, test } from "vitest";
import { getSql } from "@/db/client";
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
    skills: { react: "required", typescript: "required" },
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
