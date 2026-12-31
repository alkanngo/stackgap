// The Hacker News sample: how it is drawn (made-up posts) and what is committed about it.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { drawSample, order, perYear, DEVELOPMENT_SEED } from "../evaluation/hn/sampling";
import { summaryOf } from "../evaluation/hn/summary";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const YEARS = Array.from({ length: 11 }, (_, i) => String(2016 + i));
const posts = YEARS.flatMap((year) =>
  Array.from({ length: 200 }, (_, i) => ({
    id: `test:${year}-${i}`,
    company: `Testco ${year} ${i}`,
    title: "Test",
    textHash: `${year}-${i}`,
    year,
  })),
);

describe("the sample", () => {
  test("40 posts, three or four a year, the same each time", () => {
    const sizes = [...perYear(YEARS).values()];
    expect(sizes.reduce((a, b) => a + b)).toBe(40);
    expect(new Set(sizes)).toEqual(new Set([3, 4]));
    const sample = drawSample(posts);
    expect(sample).toHaveLength(40);
    expect(drawSample([...posts].reverse())).toEqual(sample);
  });

  test("no post that was developed on, nor a repost of one", () => {
    const developed = order(posts, DEVELOPMENT_SEED).slice(0, 1500);
    const reposts = developed.map((p) => ({ ...p, id: `${p.id}-again` }));
    const ids = new Set(developed.map((p) => p.id));
    for (const post of drawSample([...posts, ...reposts])) {
      expect(ids.has(post.id.replace(/-again$/, ""))).toBe(false);
    }
  });
});

describe("what is committed", () => {
  const sample = json("evaluation/hn/sample.json");
  const results = json("evaluation/hn/results.json");

  test("ids, months and labels, never text", () => {
    for (const ad of sample.ads) expect(Object.keys(ad)).toEqual(["id", "month"]);
    for (const ad of results.ads) {
      expect(Object.keys(ad)).toEqual(["id", "month", "reference", "predicted"]);
    }
    expect(results.ads.map((a: { id: string }) => a.id)).toEqual(
      sample.ads.map((a: { id: string }) => a.id),
    );
  });

  test("the published figures are those of the results", () => {
    expect(json("data/quality/hn-extraction.json")).toEqual(summaryOf(results));
  });
});
