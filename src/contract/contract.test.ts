import { readFileSync } from "node:fs";
import { GraphQLEnumType, buildSchema } from "graphql";
import { describe, expect, test } from "vitest";
import {
  AREAS,
  HALF_WEIGHT,
  NEXT_BEST_BASES,
  REGIONS,
  REQUIREMENTS,
  SKILL_CATEGORIES,
  SOURCES,
  TREND_STATUSES,
  WORKPLACES,
  adId,
  fieldPayloadSchema,
  normalizedAdSchema,
  reportPayloadSchema,
} from ".";

// All values below are test-only.
const field = {
  v: 2,
  generatedAt: "2000-01-01T00:00:00Z",
  skills: [{ slug: "typescript", name: "TypeScript", category: "languages" }],
  ids: ["ashby:a", "ashby:b"],
  titles: ["Test A", "Test B"],
  companies: ["Test", "Test"],
  sources: [2, 2],
  workplaces: [0, 3],
  regions: [6, 0],
  languageCodes: ["sv"],
  languages: [0, -1],
  window: { days: 45, since: "1999-11-17T00:00:00Z", until: "2000-01-01T00:00:00Z" },
  offsets: [0, 1, 1],
  skillIndexes: [0],
  halfWeights: [4],
};

describe("contract", () => {
  test("half weights are twice the spec weights", () => {
    expect(HALF_WEIGHT).toEqual({ required: 2 * 2, unknown: 1.5 * 2, preferred: 1 * 2 });
  });

  test("ad ids are source:external", () => {
    expect(adId("greenhouse", "42")).toBe("greenhouse:42");
  });

  test("field payload columns must line up", () => {
    expect(fieldPayloadSchema.safeParse(field).success).toBe(true);
    for (const broken of [
      { offsets: [0, 1] },
      { offsets: [0, 1, 0] },
      { halfWeights: [] },
      { halfWeights: [5] },
      { skillIndexes: [1] },
      { titles: ["Test A"] },
      { regions: [6] },
      { regions: [32, 0] },
      { languages: [1, -1] },
    ]) {
      expect(fieldPayloadSchema.safeParse({ ...field, ...broken }).success).toBe(false);
    }
  });

  test("normalized ads reject non-web links", () => {
    const ad = {
      source: "ashby",
      externalId: "a",
      board: "test",
      title: "Test",
      company: "Test",
      city: null,
      region: null,
      country: "ES",
      locations: [{ city: null, region: null, country: "ES", area: "europe" }],
      workplace: "remote",
      language: "en",
      url: "https://example.test/a",
      publishedAt: null,
      text: "Test-only sentence.",
    };
    expect(normalizedAdSchema.safeParse(ad).success).toBe(true);
    expect(normalizedAdSchema.safeParse({ ...ad, url: "javascript:alert(1)" }).success).toBe(false);
  });

  test("a report needs one score per live ad", () => {
    const report = {
      version: 1,
      dataDate: "2000-01-01T00:00:00Z",
      skills: [],
      counts: { scored: 0, unscored: 1, over: 0, short: 0 },
      totals: { liveAds: 1, bySource: { platsbanken: 1, greenhouse: 0, ashby: 0 } },
      histogram: Array(10).fill(0),
      scores: { have: [0], total: [0] },
      nextBest: null,
    };
    expect(reportPayloadSchema.safeParse(report).success).toBe(true);
    expect(
      reportPayloadSchema.safeParse({ ...report, scores: { have: [], total: [] } }).success,
    ).toBe(false);
  });

  test("GraphQL enums match the contract", () => {
    const schema = buildSchema(readFileSync(new URL("./schema.graphql", import.meta.url), "utf8"));
    const values = (name: string) => {
      const type = schema.getType(name);
      if (!(type instanceof GraphQLEnumType)) throw new Error(`${name} is not an enum`);
      return type.getValues().map((v) => v.name);
    };
    const expected = (list: readonly string[]) =>
      list.map((v) => v.toUpperCase().replace("-", "_"));
    expect(values("Source")).toEqual(expected(SOURCES));
    expect(values("Region")).toEqual(expected(REGIONS));
    expect(values("Area")).toEqual(expected(AREAS));
    expect(values("Workplace")).toEqual(expected(WORKPLACES));
    expect(values("Requirement")).toEqual(expected(REQUIREMENTS));
    expect(values("SkillCategory")).toEqual(expected(SKILL_CATEGORIES));
    expect(values("TrendStatus")).toEqual(expected(TREND_STATUSES));
    expect(values("NextBestBasis")).toEqual(expected(NEXT_BEST_BASES));
  });
});
