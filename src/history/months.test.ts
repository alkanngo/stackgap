import { describe, expect, test } from "vitest";
import { REDACTED_REASON, assessMonths, monthRange, type MonthHealth } from "./months";

// Test-only counts.
const healthy = (month: string): MonthHealth => ({
  month,
  total: 100,
  empty: 0,
  medianTextLength: 2000,
  all: 1000,
  unclassified: 0,
  topEmployer: 5,
});

describe("months", () => {
  test("cover 2016-01 to 2026-09 without holes", () => {
    const months = monthRange();
    expect(months).toHaveLength(129);
    expect(months.slice(0, 2)).toEqual(["2016-01", "2016-02"]);
    expect(months.slice(11, 13)).toEqual(["2016-12", "2017-01"]);
    expect(months.at(-1)).toBe("2026-09");
  });

  test("mark gaps and partial months with a reason", () => {
    const input = monthRange("2017-01", "2017-12").map(healthy);
    Object.assign(input[7]!, { topEmployer: 30 });
    Object.assign(input[1]!, { total: 0 });
    Object.assign(input[2]!, { empty: 80 });
    Object.assign(input[3]!, { empty: 10 });
    Object.assign(input[4]!, { total: 20, topEmployer: 1 });
    Object.assign(input[5]!, { medianTextLength: 200 });
    Object.assign(input[6]!, { unclassified: 900 });
    const out = assessMonths(input);
    expect(out.map((m) => m.status)).toEqual([
      "ok",
      "gap",
      "gap",
      "partial",
      "partial",
      "partial",
      "gap",
      "partial",
      "ok",
      "ok",
      "ok",
      "ok",
    ]);
    expect(out[0]!.reason).toBeNull();
    expect(out[1]!.reason).toBe("no Data/IT ads in the source");
    expect(out[2]!.reason).toBe("80 % of the ads have no description");
    expect(out[4]!.reason).toBe("only 20 % of the usual number of ads for the period");
    expect(out[5]!.reason).toBe("descriptions are much shorter than usual");
    expect(out[6]!.reason).toBe("90 % of all ads in the source have no occupation");
    expect(out[7]!.reason).toBe("30 % of the ads come from a single employer");
  });

  test("mark the periods with sentences removed by the source", () => {
    const out = assessMonths(monthRange().map(healthy));
    const status = (month: string) => out.find((m) => m.month === month)!.status;
    expect(["2019-12", "2022-08", "2022-12"].map(status)).toEqual(["ok", "ok", "ok"]);
    expect(["2020-01", "2022-07", "2023-01", "2026-09"].map(status)).toEqual(
      Array(4).fill("partial"),
    );
    expect(out.at(-1)!.reason).toBe(REDACTED_REASON);
  });
});
