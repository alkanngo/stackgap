// The Hacker News quarters: counts below are made up, for tests only.
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { GET as getCsv } from "@/app/trends.csv/route";
import { loadHnPage } from "@/app/trends/hn-data";
import { getSql } from "@/db/client";
import { runMetric } from "@/lib/metrics/run";
import { getHiringTrends } from "./trends";
import { createTestDatabase } from "./testing";

vi.mock("server-only", () => ({}));

let database: Awaited<ReturnType<typeof createTestDatabase>>;

const QUARTERS = [2016, 2017].flatMap((y) => [1, 2, 3, 4].map((n) => `${y}-Q${n}`));

beforeAll(async () => {
  database = await createTestDatabase();
  const sql = getSql();
  for (const [i, quarter] of QUARTERS.entries()) {
    const late = i >= 4;
    await sql`insert into hn_totals values (${quarter}, 3, 100)`;
    // react doubles; go falls; rust never reaches 50 posts in either year.
    for (const [slug, ads] of [
      ["react", late ? 40 : 20],
      ["java", late ? 15 : 30],
      ["rust", late ? 12 : 1],
    ] as const) {
      await sql`insert into hn_quarters values (${quarter}, ${slug}, ${ads})`;
    }
  }
});

afterAll(() => database?.drop());

describe("Hacker News quarters", () => {
  test("a series has every quarter, a skill no post names as zero", async () => {
    const [go] = await getHiringTrends(["go"], "2017-Q3");
    expect(go!.points).toEqual([
      { quarter: "2017-Q3", threads: 3, ads: 0, totalAds: 100, share: 0 },
      { quarter: "2017-Q4", threads: 3, ads: 0, totalAds: 100, share: 0 },
    ]);
    await expect(getHiringTrends(["react"], "2017-03")).rejects.toThrow("YYYY-Qn");
    await expect(getHiringTrends(["nope"])).rejects.toThrow();
  });

  test("compares the first full year with the last four quarters, by the metrics", async () => {
    const data = await loadHnPage((defaults) => defaults);
    expect(data.periods).toEqual({
      before: { from: "2016-Q1", to: "2016-Q4" },
      after: { from: "2017-Q1", to: "2017-Q4" },
    });
    // rust has 48 posts in the later year, under the minimum.
    expect(data.movers.map((m) => m.slug)).toEqual(["java", "react"]);
    expect(data.lead).toMatchObject({ slug: "react", before: 0.2, after: 0.4, multiple: 2 });
    expect(data.posts).toBe(800);
    expect(data.threads).toBe(24);
    const { before, after } = data.periods!;
    for (const m of data.movers) {
      const skill = { skill: m.slug };
      expect(await runMetric("trend.hn.period.share", { ...skill, ...before })).toBe(m.before);
      expect(await runMetric("trend.hn.period.share", { ...skill, ...after })).toBe(m.after);
      const both = { ...skill, ...before, since: after.from, until: after.to };
      expect(await runMetric("trend.hn.change", both)).toBeCloseTo(m.change, 12);
    }
    expect(await runMetric("trend.hn.period.posts", before)).toBe(400);
    const one = { skill: "react", quarter: "2016-Q1" };
    expect(await runMetric("trend.hn.quarter.ads", one)).toBe(20);
    expect(await runMetric("trend.hn.quarter.share", one)).toBe(0.2);
    expect(await runMetric("trend.hn.quarter.total", { quarter: "2016-Q1" })).toBe(100);
    expect(await runMetric("trend.hn.quarter.share", { ...one, quarter: "2030-Q1" })).toBeNull();
  });

  test("the CSV is Hacker News unless the Swedish data is asked for", async () => {
    const res = await getCsv(new Request("http://localhost/trends.csv?skills=react"));
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="stackgap-trends-hn.csv"',
    );
    const lines = (await res.text()).split("\r\n");
    expect(lines.slice(0, 2)).toEqual([
      "quarter,skill,posts,total_posts,share,threads,unfinished",
      "2016-Q1,react,20,100,0.200000,3,no",
    ]);
    expect(lines).toHaveLength(10);
    const sweden = await getCsv(new Request("http://localhost/trends.csv?data=sweden"));
    expect((await sweden.text()).split("\r\n")[0]).toContain("month,skill,status");
    expect((await getCsv(new Request("http://localhost/trends.csv?skills=nope"))).status).toBe(400);
  });
});
