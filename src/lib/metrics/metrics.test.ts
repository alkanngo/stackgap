/** The metric SQL must agree with src/lib/match and with the job queries. */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { getSql } from "@/db/client";
import type { Requirement, TrendsFile } from "@/contract";
import { createFieldIndex, nextBestSkill, scoreAd, scoreAll } from "@/lib/match";
import { FULL_SKILLS } from "@/lib/match/rank";
import { getFieldPayload } from "@/server/field";
import { loadTrendsPage } from "@/app/trends/data";
import { findJobs, type JobFilter } from "@/server/jobs";
import { createReport, findReport } from "@/server/reports";
import { createTestDatabase, insertAd } from "@/server/testing";
import { METRICS } from "./registry";
import { runMetric } from "./run";

// The page's own query is checked against the metric; it may only be imported on the server.
vi.mock("server-only", () => ({}));

const SLUGS = ["react", "typescript", "python", "go", "sql", "css"];
const REQUIREMENTS: Requirement[] = ["required", "unknown", "preferred"];

/** Deterministic pseudo-random numbers, so a failure can be reproduced. */
let state = 7;
const random = (n: number) => {
  state = (state * 48271) % 2147483647;
  return state % n;
};

let database: Awaited<ReturnType<typeof createTestDatabase>>;
const ads = new Map<string, { slug: string; requirement: Requirement }[]>();
const months: TrendsFile["months"] = [
  { month: "2026-01", status: "gap", totalAds: 0, rawAds: 0, skills: {} },
  { month: "2026-02", status: "ok", totalAds: 7, rawAds: 8, skills: { react: 3 } },
  { month: "2026-03", status: "partial", totalAds: 9, rawAds: 12, skills: { go: 2 } },
];

beforeAll(async () => {
  database = await createTestDatabase();
  for (let i = 0; i < 90; i++) {
    const skills: Record<string, Requirement> = {};
    for (let n = random(6); n > 0; n--) {
      skills[SLUGS[random(SLUGS.length)]!] = REQUIREMENTS[random(3)]!;
    }
    const id = await insertAd({
      id: String(i),
      source: i % 3 === 0 ? "ashby" : "platsbanken",
      title: i % 10 === 0 ? "Frontend 100%_engineer" : undefined,
      country: i % 2 ? "SE" : "ES",
      workplace: i % 5 ? "onsite" : "remote",
      skills,
    });
    ads.set(
      id,
      Object.entries(skills).map(([slug, requirement]) => ({ slug, requirement })),
    );
  }
  await insertAd({ id: "closed", closedAt: "2026-01-01T00:00:00Z", skills: { react: "required" } });
  const sql = getSql();
  for (const m of months) {
    await sql`insert into trend_totals (month, total_ads, raw_ads, status)
      values (${m.month}, ${m.totalAds}, ${m.rawAds}, ${m.status})`;
    for (const [slug, n] of Object.entries(m.skills)) {
      await sql`insert into trend_months values (${m.month}, ${slug}, ${n})`;
    }
  }
});

afterAll(() => database?.drop());

/** The ads that `added` takes over the line. */
const crossing = (skills: readonly string[], added: readonly string[]) =>
  [...ads.values()].filter((ad) => {
    const now = scoreAd(ad, new Set(skills));
    return now.scored && !now.over && scoreAd(ad, new Set([...skills, ...added])).over;
  });

const stacks = [[], ["react"], ["react", "typescript", "css"], ["python", "sql", "go"], SLUGS];

describe.each(stacks.map((s) => ({ name: s.join(",") || "nothing", skills: s })))(
  "stack $name",
  ({ skills }) => {
    test("counts, median and average agree with the library", async () => {
      const results = [...ads.values()].map((ad) => scoreAd(ad, new Set(skills)));
      const scored = results.filter((r) => r.scored);
      const over = scored.filter((r) => r.over).length;
      const percents = scored
        .map((r) => Math.floor((100 * r.have) / r.total))
        .sort((a, b) => a - b);
      const mid = (percents.length - 1) / 2;
      const median = Math.floor((percents[Math.floor(mid)]! + percents[Math.ceil(mid)]!) / 2);
      const average = Math.floor(percents.reduce((a, b) => a + b, 0) / percents.length);

      expect(await runMetric("stack.over", { skills })).toBe(over);
      expect(await runMetric("stack.short", { skills })).toBe(scored.length - over);
      // the three distances: whether any one unowned skill takes an ad over the line
      const oneAway = [...ads.values()].filter((ad) => {
        const now = scoreAd(ad, new Set(skills));
        return (
          now.scored && !now.over && SLUGS.some((s) => scoreAd(ad, new Set([...skills, s])).over)
        );
      }).length;
      expect(await runMetric("stack.reach.one", { skills })).toBe(oneAway);
      expect(await runMetric("stack.reach.further", { skills })).toBe(
        scored.length - over - oneAway,
      );
      expect(await runMetric("stack.match.median", { skills })).toBe(median);
      expect(await runMetric("stack.match.average", { skills })).toBe(average);
      expect(await runMetric("ads.scored")).toBe(scored.length);
      expect(await runMetric("ads.unscored")).toBe(results.length - scored.length);
    });

    test("moved ads agree with the library, for every added skill", async () => {
      const index = createFieldIndex(await getFieldPayload());
      const before = scoreAll(index, skills).counts.over;
      for (const skill of SLUGS) {
        const after = scoreAll(index, [...skills, skill]).counts.over;
        const moved = crossing(skills, [skill]);
        const full = moved.filter((ad) => ad.length >= FULL_SKILLS).length;
        // advice counts ads naming four skills or more; those naming two or three stand apart
        expect(await runMetric("stack.moved", { skills, skill })).toBe(full);
        expect(await runMetric("stack.moved.thin", { skills, skill })).toBe(moved.length - full);
        expect(moved.length).toBe(after - before);
      }
      const best = nextBestSkill(index, skills);
      if (best) {
        expect(await runMetric("stack.moved", { skills, skill: best.slug })).toBe(best.adsMoved);
      }
    });

    test("ads moved by two skills agree with the library", async () => {
      for (const [i, first] of SLUGS.entries()) {
        const second = SLUGS[(i + 1) % SLUGS.length]!;
        // ad by ad: every one that crosses the line with both added
        const moved = crossing(skills, [first, second]);
        const full = moved.filter((ad) => ad.length >= FULL_SKILLS).length;
        expect(await runMetric("stack.pair", { skills, first, second })).toBe(full);
        expect(await runMetric("stack.pair.thin", { skills, first, second })).toBe(
          moved.length - full,
        );
      }
    });

    test("one ad's match and skill count agree with the library", async () => {
      for (const [id, ad] of [...ads].slice(0, 30)) {
        const r = scoreAd(ad, new Set(skills));
        expect(await runMetric("job.match", { id, skills })).toBe(
          r.scored ? Math.floor((100 * r.have) / r.total) : null,
        );
        expect(await runMetric("job.skills", { id })).toBe(ad.length);
      }
    });
  },
);

test.each<JobFilter>([
  {},
  { sources: [] },
  { sources: ["ashby"], workplace: ["remote", "onsite"] },
  { country: "se", skills: ["react", "python"] },
  { q: " 100%_ENG " },
  { q: "%" },
  { minMatch: 0 },
  { minMatch: 67 },
  { over: true },
  { over: false, q: "title" },
])("jobs.count agrees with the job list: %o", async (filter) => {
  for (const mySkills of [[], ["react", "typescript", "sql"]]) {
    const page = await findJobs({ filter, mySkills, first: 0 });
    expect(await runMetric("jobs.count", { ...filter, mySkills })).toBe(page.totalCount);
  }
});

test("plain breakdowns", async () => {
  const react = [...ads.values()].filter((a) => a.some((s) => s.slug === "react")).length;
  expect(await runMetric("skill.ads", { skill: "react" })).toBe(react);
  expect(await runMetric("ads.live.country", { country: "se" })).toBe(45);
  expect(await runMetric("ads.live.workplace", { workplace: "remote" })).toBe(18);
  expect(await runMetric("boards.live.source", { source: "ashby" })).toBe(1);
  expect(await runMetric("ingest.last.source", { source: "ashby" })).toBeNull();
});

test("trend values, with a gap as no value", async () => {
  const react = { skill: "react" };
  expect(await runMetric("trend.month.ads", { ...react, month: "2026-02" })).toBe(3);
  expect(await runMetric("trend.month.total", { month: "2026-02" })).toBe(7);
  expect(await runMetric("trend.month.share", { ...react, month: "2026-02" })).toBe(3 / 7);
  expect(await runMetric("trend.month.share", { ...react, month: "2026-01" })).toBeNull();
  const period = { ...react, from: "2026-01", to: "2026-03" };
  expect(await runMetric("trend.period.first", period)).toBe(3 / 7);
  expect(await runMetric("trend.period.last", period)).toBe(0);
});

test("period, change and month-status values use complete months only", async () => {
  const react = { skill: "react" };
  const period = { from: "2026-01", to: "2026-03" };
  // 2026-01 is a gap and 2026-03 is partial: only 2026-02 counts.
  expect(await runMetric("trend.period.share", { ...react, ...period })).toBe(3 / 7);
  expect(
    await runMetric("trend.period.share", { ...react, from: "2026-03", to: "2026-03" }),
  ).toBeNull();
  for (const status of ["ok", "partial", "gap"]) {
    expect(await runMetric("trend.months.status", { status })).toBe(1);
  }
});

test("growth and change to today compare the period with the open ads", async () => {
  const sql = getSql();
  await sql`insert into trend_totals values ('2020-01', 1000, 'ok')`;
  const share = (skill: string) => runMetric("trend.live.share", { skill }) as Promise<number>;
  const [react, css] = [await share("react"), await share("css")];
  // react had a tenth of today's share; css had less than 1 %, so it cannot lead.
  const then = Math.round((react / 10) * 1000);
  await sql`insert into trend_months values ('2020-01', 'react', ${then}), ('2020-01', 'css', 1)`;
  expect(react).toBeGreaterThanOrEqual(0.1);
  expect(css).toBeGreaterThanOrEqual(0.05);
  const period = { from: "2020-01", to: "2020-01" };
  expect(await runMetric("trend.growth.top", period)).toBeCloseTo(react / (then / 1000), 10);
  expect(await runMetric("trend.live.change", { skill: "react", ...period })).toBeCloseTo(
    react - then / 1000,
    10,
  );
  await sql`delete from trend_months where month = '2020-01'`;
  await sql`delete from trend_totals where month = '2020-01'`;
});

test("share of open Platsbanken ads ignores other sources and closed ads", async () => {
  const platsbanken = [...ads].filter(([id]) => id.startsWith("platsbanken:"));
  const react = platsbanken.filter(([, a]) => a.some((s) => s.slug === "react")).length;
  expect(await runMetric("trend.live.share", { skill: "react" })).toBe(react / platsbanken.length);
});

test("an employer's copies of one text count once in today's share", async () => {
  const sql = getSql();
  const share = () => runMetric("trend.live.share", { skill: "react" });
  const before = await share();
  const open = [...ads.keys()].filter((id) => id.startsWith("platsbanken:")).length;
  const copies = ["copy-1", "copy-2", "copy-3"];
  for (const id of copies) {
    await insertAd({ id, company: "Copying AB", skills: { react: "required" } });
  }
  try {
    const withReact = (before as number) * open;
    // Without a fingerprint every copy counts.
    expect(await share()).toBeCloseTo((withReact + 3) / (open + 3), 12);
    await sql`update ads set text_hash = 'same' where external_id = any(${copies})`;
    expect(await share()).toBeCloseTo((withReact + 1) / (open + 1), 12);
    expect((await loadTrendsPage(() => [])).live.react).toBeCloseTo(
      (withReact + 1) / (open + 1),
      12,
    );
  } finally {
    await sql`delete from ads where external_id = any(${copies})`;
  }
});

test("today's share counts the live set, not every open ad", async () => {
  const sql = getSql();
  const platsbanken = [...ads].filter(([id]) => id.startsWith("platsbanken:"));
  const react = platsbanken.filter(([, a]) => a.some((s) => s.slug === "react"));
  const [out] = react[0]!;
  await sql`create table gone as select * from live_ads where ad_id = ${out}`;
  await sql`delete from live_ads where ad_id = ${out}`;
  try {
    expect(await runMetric("trend.live.ads")).toBe(platsbanken.length - 1);
    expect(await runMetric("trend.live.share", { skill: "react" })).toBe(
      (react.length - 1) / (platsbanken.length - 1),
    );
  } finally {
    await sql`insert into live_ads select * from gone`;
    await sql`drop table gone`;
  }
});

test("report numbers are the frozen ones", async () => {
  const { id, payload } = await createReport(["react", "css"]);
  for (const count of ["scored", "unscored", "over", "short"] as const) {
    expect(await runMetric("report.count", { id, count })).toBe(payload.counts[count]);
  }
  expect(await runMetric("report.live", { id })).toBe(payload.totals.liveAds);
  expect(await runMetric("report.source", { id, source: "ashby" })).toBe(30);
  expect(await runMetric("report.skill.ads", { id, skill: "css" })).toBe(payload.skills[1]!.ads);
  expect(await runMetric("report.histogram", { id, bucket: 7 })).toBe(payload.histogram[7]);
  expect(await runMetric("report.moved", { id })).toBe(payload.nextBest?.adsMoved ?? null);
  const { named } = (await findReport(id))!;
  const groups = named!.groups!;
  expect(groups.one + groups.two + groups.more).toBe(payload.counts.short);
  expect(groups.one).toBe(await runMetric("stack.reach.one", { skills: ["react", "css"] }));
  for (const group of ["one", "two", "more"] as const) {
    expect(await runMetric("report.reach", { id, group })).toBe(groups[group]);
  }
  const h = payload.histogram;
  for (const [band, from, to] of [
    ["far", 0, 3],
    ["mid", 3, 5],
    ["near", 5, 7],
  ] as const) {
    const sum = h.slice(from, to).reduce((a, b) => a + b, 0);
    expect(await runMetric("report.match.band", { id, band })).toBe(sum);
  }
  expect(named!.next.length).toBeGreaterThan(0);
  expect(named!.matches.length).toBeGreaterThan(0);
  for (const { slug, adsMoved } of named!.next) {
    expect(await runMetric("report.next.moved", { id, skill: slug })).toBe(adsMoved);
  }
  for (const { id: ad, percent } of named!.matches) {
    expect(await runMetric("report.match.percent", { id, ad })).toBe(percent);
  }
});

test("wrong or unexpected parameters are refused", async () => {
  await expect(runMetric("skill.ads")).rejects.toThrow();
  await expect(runMetric("skill.ads", { skill: "react", extra: 1 })).rejects.toThrow();
  await expect(runMetric("ads.live", { skill: "react" })).rejects.toThrow();
  await expect(runMetric("ads.live", { region: "mars" })).rejects.toThrow();
  await expect(runMetric("skills.tracked", { skill: "react" })).rejects.toThrow(/no parameters/);
});

test("every metric with parameters uses each placeholder it declares", () => {
  for (const m of METRICS) {
    const keys = Object.keys(m.params?.shape ?? {});
    const used = new Set(m.sql.match(/\$\d+/g) ?? []);
    expect([...used].sort(), m.id).toEqual(keys.map((_, i) => `$${i + 1}`).sort());
  }
});
