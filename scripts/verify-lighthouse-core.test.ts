import { describe, expect, test } from "vitest";
import { belowThreshold, median, medianRun, table, type Run } from "./verify-lighthouse-core";

// Test-only values.
const run: Run = {
  performance: 90,
  accessibility: 100,
  bestPractices: 100,
  seo: 100,
  lcp: 2000,
  tbt: 100,
  cls: 0,
};

describe("lighthouse summary", () => {
  test("median of odd and even lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(() => median([])).toThrow();
  });

  test("takes each measure's own median", () => {
    const result = medianRun([
      { ...run, performance: 50, lcp: 9000 },
      { ...run, performance: 86, lcp: 1000 },
      { ...run, performance: 99, lcp: 3000 },
    ]);
    expect(result.performance).toBe(86);
    expect(result.lcp).toBe(3000);
  });

  test("applies 85 and 95", () => {
    expect(belowThreshold({ ...run, performance: 85, accessibility: 95 })).toEqual([]);
    expect(belowThreshold({ ...run, performance: 84, accessibility: 94 })).toEqual([
      "performance 84 < 85",
      "accessibility 94 < 95",
    ]);
  });

  test("prints one line per page", () => {
    expect(table([{ name: "/", run }]).split("\n")).toHaveLength(2);
  });
});
