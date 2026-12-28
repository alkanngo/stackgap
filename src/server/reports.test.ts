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

test("a report stored without names still opens and claims none", async () => {
  const { id, payload } = await createReport(["react"]);
  await getSql()`update reports set payload = payload - 'named' where id = ${id}`;
  expect(await findReport(id)).toMatchObject({ payload, named: null });
});
