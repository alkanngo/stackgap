/** The live set and its regions (SPEC 11.2, 11.3): every server reading of "live" agrees. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getSql } from "@/db/client";
import { REGIONS, type AdLocation, type Region } from "@/contract";
import { runMetric } from "@/lib/metrics/run";
import { inRegion } from "@/lib/regions";
import { getFieldPayload } from "./field";
import { findJobs } from "./jobs";
import { getRegionInfo } from "./regions";
import { createReport, findReport } from "./reports";
import { listSkills } from "./skills";
import { getStats } from "./stats";
import { createTestDatabase, insertAd } from "./testing";

const at = (city: string, country: string, area: AdLocation["area"]): AdLocation => ({
  city,
  region: null,
  country,
  area,
});
const STOCKHOLM = at("Stockholm", "SE", "europe");
const BERLIN = at("Berlin", "DE", "europe");
const BOSTON = at("Boston", "US", "north-america");
const TOKYO = at("Tokyo", "JP", "asia-pacific");
const CAIRO = at("Cairo", "EG", "elsewhere");

let database: Awaited<ReturnType<typeof createTestDatabase>>;

const stack = { react: "required", typescript: "required" } as const;

beforeAll(async () => {
  database = await createTestDatabase();
  await insertAd({ id: "stockholm", locations: [STOCKHOLM], language: "sv", skills: stack });
  await insertAd({ id: "boston-berlin", locations: [BOSTON, BERLIN], skills: stack });
  await insertAd({ id: "tokyo", locations: [TOKYO], workplace: "remote", skills: stack });
  await insertAd({ id: "cairo", locations: [CAIRO], skills: stack });
  await insertAd({ id: "nowhere", skills: { react: "required" } });
  // open, and outside the live set: too old, or merged into another ad
  await insertAd({ id: "unlisted", live: false, locations: [STOCKHOLM], skills: stack });
  await getSql()`
    insert into live_window (id, days, since, until, ads, computed_at)
    values (1, 45, '2026-11-01T00:00:00Z', '2026-12-16T00:00:00Z', 5, '2026-12-16T00:00:00Z')`;
});

afterAll(() => database?.drop());

const LIVE: Record<Region, string[]> = {
  worldwide: ["boston-berlin", "cairo", "nowhere", "stockholm", "tokyo"],
  "north-america": ["boston-berlin"],
  europe: ["boston-berlin", "stockholm"],
  sweden: ["stockholm"],
  "asia-pacific": ["tokyo"],
  remote: ["tokyo"],
};

describe.each(REGIONS.map((region) => ({ region })))("$region", ({ region }) => {
  const ids = LIVE[region];

  test("stats, skills, the list, the field and the metrics count the same ads", async () => {
    expect((await getStats(region)).liveAds).toBe(ids.length);
    expect((await listSkills(region)).find((s) => s.slug === "react")!.ads).toBe(ids.length);
    const list = await findJobs({ filter: { region }, first: 50 });
    expect(list.edges.map((e) => e.node.id.split(":")[1]).sort()).toEqual(ids);
    const field = await getFieldPayload();
    expect(field.ids.filter((_, i) => inRegion(field.regions[i]!, region))).toHaveLength(
      ids.length,
    );
    expect((await getRegionInfo()).counts[region]).toBe(ids.length);
    expect(await runMetric("ads.live", { region })).toBe(ids.length);
    expect(await runMetric("jobs.count", { region })).toBe(ids.length);
    expect(await runMetric("skill.ads", { skill: "react", region })).toBe(ids.length);
    expect(await runMetric("stack.over", { skills: ["react", "typescript"], region })).toBe(
      ids.filter((id) => id !== "nowhere").length,
    );
  });

  test("a report freezes the region's block, and its numbers can be asked for", async () => {
    const report = await createReport(["react", "typescript"], region);
    const { id } = report;
    expect(report).toMatchObject({ region, madeFor: region });
    expect(report.payload.totals.liveAds).toBe(ids.length);
    expect(await runMetric("report.live", { id })).toBe(ids.length);
    for (const other of REGIONS) {
      const shown = (await findReport(id, other))!;
      expect(shown.payload.totals.liveAds).toBe(LIVE[other].length);
      expect(shown.regions!.counts[other]).toBe(LIVE[other].length);
      expect(await runMetric("report.live", { id, region: other })).toBe(LIVE[other].length);
      expect(await runMetric("report.count", { id, region: other, count: "over" })).toBe(
        shown.payload.counts.over,
      );
    }
  });
});

test("the field names the window and the languages; a country matches any place", async () => {
  const field = await getFieldPayload();
  expect(field.window).toEqual({
    days: 45,
    since: "2026-11-01T00:00:00.000Z",
    until: "2026-12-16T00:00:00.000Z",
  });
  const stockholm = field.ids.findIndex((id) => id.endsWith(":stockholm"));
  expect(field.languageCodes[field.languages[stockholm]!]).toBe("sv");
  expect(field.languages.filter((n) => n === -1)).toHaveLength(4);

  const german = await findJobs({ filter: { country: "de" }, first: 50 });
  expect(german.edges.map((e) => e.node.id.split(":")[1])).toEqual(["boston-berlin"]);
  expect(german.edges[0]!.node.locations.map((l) => l.city)).toEqual(["Boston", "Berlin"]);
  expect(await runMetric("ads.live.outside")).toBe(2);
  expect(await runMetric("live.window.days")).toBe(45);
});
