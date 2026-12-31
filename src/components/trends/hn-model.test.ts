import { describe, expect, it } from "vitest";
import { hnPeriodName, hnPeriods, parseSource, quarterName } from "./hn-model";

const quarters = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((y) =>
    [1, 2, 3, 4].map((n) => ({ quarter: `${y}-Q${n}`, threads: 3, ads: 1 })),
  );

describe("periods", () => {
  it("are the first full year and the last four finished quarters", () => {
    // Read on the last day of 2026: Q4 2026 is not over.
    expect(hnPeriods(quarters(2016, 2026), "2026-12-31")).toEqual({
      before: { from: "2016-Q1", to: "2016-Q4" },
      after: { from: "2025-Q4", to: "2026-Q3" },
    });
    // A history that starts inside a year takes the next whole one.
    expect(hnPeriods(quarters(2016, 2018).slice(1), "2030-01-01")!.before.from).toBe("2017-Q1");
  });

  it("never share a quarter", () => {
    expect(hnPeriods(quarters(2016, 2016), "2030-01-01")).toBeNull();
    expect(hnPeriods([], "2030-01-01")).toBeNull();
  });

  it("are named", () => {
    expect(quarterName("2026-Q3")).toBe("Q3 2026");
    expect(hnPeriodName({ from: "2016-Q1", to: "2016-Q4" })).toBe("2016");
    expect(hnPeriodName({ from: "2025-Q4", to: "2026-Q3" })).toBe("Q4 2025 to Q3 2026");
  });
});

describe("which source an address asks for", () => {
  it.each([
    [{}, "hn"],
    [{ skills: "react,go" }, "hn"],
    [{ data: "sweden" }, "sweden"],
    [{ data: "sweden", skills: "go" }, "sweden"],
    [{ data: "hn", view: "month" }, "hn"],
    [{ data: "other" }, "hn"],
    // Links from before there were two views.
    [{ view: "month" }, "sweden"],
    [{ from: "2022-08", skills: "go" }, "sweden"],
    [{ to: "2019-12" }, "sweden"],
    [{ min: "1" }, "sweden"],
    [{ all: "1" }, "sweden"],
    [{ from: "2022-Q3" }, "hn"],
  ] as const)("%o is %s", (params, source) => {
    expect(parseSource(params)).toBe(source);
  });
});
