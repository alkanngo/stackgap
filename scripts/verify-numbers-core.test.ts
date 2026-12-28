import { describe, expect, test } from "vitest";
import { mismatch, strayNumbers } from "./verify-numbers-core";

// Hand-written test sentences.
describe("strayNumbers", () => {
  test.each([
    "Updated 28 December 2026 at 13:05",
    "Data from 2016-01 to 2026-09",
    "Monthly share since 2016",
    "Jan 2016 to Sep 2026",
    "History up to 2026-Q3",
    "C++20, ES2023, K6 and Neo4j",
    "Version v2 of the report, ISO 27001",
    "Over the line means 70 % or more",
    "Ads with fewer than 2 skills have no score",
  ])("allows %s", (text) => {
    expect(strayNumbers(text)).toEqual([]);
  });

  test.each([
    ["3 121 live ads", "3 121"],
    ["1,204 companies", "1,204"],
    ["2026 ads", "2026"],
    ["12k ads", "12"],
    ["Precision 0.93", "0.93"],
    ["71 % of ads", "71"],
    ["170% more", "170"],
  ])("flags %s", (text, number) => {
    expect(strayNumbers(text)).toEqual([number]);
  });

  test("ignores digits inside known names", () => {
    expect(strayNumbers("Engineer at Studio 54", ["Studio 54"])).toEqual([]);
    expect(strayNumbers("54 ads at Studio 54", ["Studio 54"])).toEqual(["54"]);
  });
});

describe("mismatch", () => {
  test("accepts the same number and grouped text", () => {
    expect(mismatch("3121", 3121, "3,121")).toBeNull();
    expect(mismatch("2000-01-01T00:00:00Z", "2000-01-01T00:00:00Z", "1 January 2000")).toBeNull();
  });

  test("rejects a wrong attribute, wrong text or missing value", () => {
    expect(mismatch("3120", 3121, "3,120")).toMatch("query says 3121");
    expect(mismatch("3121", 3121, "3,000")).toMatch("shows");
    expect(mismatch("", 0, "0")).toMatch("data-value");
    expect(mismatch(null, 1, "1")).toBe("no data-value");
    expect(mismatch("1", null, "1")).toBe("the query returns no value");
  });

  test("compares a shown percentage with a whole percent or a fraction", () => {
    expect(mismatch("74", 74, "74 %")).toBeNull();
    expect(mismatch("0.1234", 0.1234, "12.3%")).toBeNull();
    expect(mismatch("74", 74, "80 %")).toMatch("shows");
    expect(mismatch("0.1234", 0.1234, "13.3 %")).toMatch("shows");
  });
});
