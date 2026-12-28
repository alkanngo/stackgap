import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  disagreements,
  labelFileSchema,
  labelsFor,
  reference,
  toLabels,
  type Labels,
} from "../evaluation/labels";
import {
  agreement,
  cohenKappa,
  presence,
  qualitySummary,
  requirementScores,
  wilson,
} from "../evaluation/metrics";
import { developmentAds } from "../evaluation/sample-file";
import { stratifiedSample, unseen } from "../evaluation/sampling";
import { scrubForLabelling } from "../evaluation/scrub-text";
import { TAXONOMY } from "../src/lib/skills/taxonomy";

// Every ad and label below is test-only.
const ads = [
  ...Array.from({ length: 80 }, (_, i) => ({
    id: `p:${i}`,
    source: "platsbanken",
    language: "sv",
  })),
  ...Array.from({ length: 20 }, (_, i) => ({
    id: `e:${i}`,
    source: "platsbanken",
    language: "en",
  })),
  ...Array.from({ length: 20 }, (_, i) => ({ id: `g:${i}`, source: "greenhouse", language: "en" })),
  ...Array.from({ length: 20 }, (_, i) => ({ id: `a:${i}`, source: "ashby", language: null })),
];

describe("sampling", () => {
  test("is stratified and does not depend on input order", () => {
    const sample = stratifiedSample(ads);
    const size = (s: string) => sample.filter((a) => a.stratum === s).length;
    expect([
      size("platsbanken-sv"),
      size("platsbanken-en"),
      size("greenhouse"),
      size("ashby"),
    ]).toEqual([30, 10, 10, 10]);
    expect(new Set(sample.map((a) => a.id)).size).toBe(60);
    expect(stratifiedSample([...ads].reverse())).toEqual(sample);
    expect(stratifiedSample(ads, "another seed")).not.toEqual(sample);
  });

  test("fails when a stratum is too small", () => {
    expect(() => stratifiedSample(ads.filter((a) => a.source !== "ashby"))).toThrow("ashby");
  });
});

const labels = (entries: Record<string, Record<string, "required" | "preferred" | "unknown">>) =>
  new Map<string, Labels>(
    Object.entries(entries).map(([id, l]) => [
      id,
      toLabels(Object.entries(l).map(([slug, requirement]) => ({ slug, requirement }))),
    ]),
  );

describe("labels", () => {
  const a = labels({ x: { react: "required", go: "preferred" }, y: {} });
  const b = labels({ x: { react: "preferred" }, y: { java: "unknown" } });

  test("lists disagreements and applies the adjudication", () => {
    expect(disagreements(a, b).map((d) => d.slug)).toEqual(["go", "react", "java"]);
    const gold = reference(a, b, {
      ads: { x: { go: null, react: "required" }, y: { java: "unknown" } },
    });
    expect([...gold.get("x")!]).toEqual([["react", "required"]]);
    expect([...gold.get("y")!]).toEqual([["java", "unknown"]]);
    expect(() => reference(a, b, { ads: {} })).toThrow("3 disagreements");
  });

  test("rejects unknown slugs, duplicates and missing ads", () => {
    const entry = { slug: "react", requirement: "required" };
    const file = (list: unknown[]) => ({ labeller: "a", ads: { x: list } });
    expect(labelFileSchema.safeParse(file([entry])).success).toBe(true);
    expect(labelFileSchema.safeParse(file([entry, entry])).success).toBe(false);
    expect(labelFileSchema.safeParse(file([{ ...entry, slug: "nope" }])).success).toBe(false);
    expect(() => labelsFor(labelFileSchema.parse(file([])), ["x", "y"])).toThrow("y is missing");
    expect(() => labelsFor(labelFileSchema.parse(file([])), ["y"])).toThrow("not in the sample");
  });
});

describe("scores", () => {
  const gold = labels({ x: { react: "required", go: "preferred" }, y: { java: "unknown" }, z: {} });
  const predicted = labels({ x: { react: "preferred", rust: "unknown" }, y: {}, z: {} });

  test("presence: micro, macro over ads and per skill", () => {
    const result = presence(gold, predicted);
    expect(result.micro).toMatchObject({ tp: 1, fp: 1, fn: 2, precision: 0.5, recall: 1 / 3 });
    expect(result.micro.f1).toBeCloseTo(0.4);
    // Ad y has no prediction, so it only counts for recall and F1; ad z for nothing.
    expect(result.macro).toEqual({ precision: 0.5, recall: 0.25, f1: 0.25 });
    expect(result.perSkill.find((s) => s.slug === "rust")).toMatchObject({
      precision: 0,
      recall: null,
    });
  });

  test("the summary the app reads", () => {
    const summary = qualitySummary({
      generatedAt: "2000-01-02T03:04:05Z",
      extractorVersion: 1,
      sampleSize: 3,
      presence: presence(gold, predicted),
    });
    expect(summary).toMatchObject({ precision: 0.5, recall: 1 / 3, n: 3, labelledBy: "AI" });
    expect(summary.date).toBe("2000-01-02");
    expect(summary.caveats.join(" ")).toMatch(/same AI model.*overstates.*development rounds/s);
    expect(summary.recallInterval).not.toBeNull();
  });

  test("requirement class on shared skills", () => {
    const result = requirementScores(gold, predicted);
    expect(result).toMatchObject({ n: 1, correct: 0, accuracy: 0 });
    expect(result.confusion.required.preferred).toBe(1);
  });

  test("Wilson interval matches the textbook value", () => {
    const interval = wilson(8, 10)!;
    expect(interval.low).toBeCloseTo(0.4902, 3);
    expect(interval.high).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toBeNull();
  });

  test("Cohen's kappa", () => {
    const pairs = [
      ...Array<[string, string]>(20).fill(["y", "y"]),
      ...Array<[string, string]>(5).fill(["y", "n"]),
      ...Array<[string, string]>(10).fill(["n", "y"]),
      ...Array<[string, string]>(15).fill(["n", "n"]),
    ];
    expect(cohenKappa(pairs)).toBeCloseTo(0.4);
    expect(cohenKappa([["y", "y"]])).toBeNull();
    expect(agreement(gold, gold, ["react", "go", "java"]).presence).toMatchObject({
      f1: 1,
      kappa: 1,
      items: 9,
    });
  });
});

test("the published sample leaves out what a development round has seen", () => {
  const ad = (id: string, title: string, textHash: string | null) => ({
    id,
    company: "Testbolag",
    title,
    textHash,
  });
  const used = [ad("u:1", "Developer", "h1")];
  const candidates = [
    ad("u:1", "Other", "h2"),
    ad("n:1", "developer ", "h3"),
    ad("n:2", "Tester", "h1"),
    ad("n:3", "Analyst", "h4"),
    ad("n:4", "Architect", "h4"),
    ad("n:5", "Designer", null),
    ad("n:6", "Writer", null),
  ];
  expect(unseen(candidates, used).map((a) => a.id)).toEqual(["n:3", "n:5", "n:6"]);
});

test("both development rounds are excluded and their labels are keyed by ad id", () => {
  const ids = developmentAds().map((a) => a.id);
  expect(new Set(ids).size).toBe(120);
  for (const round of ["round-1", "round-2"]) {
    for (const name of ["a", "b"]) {
      const path = `evaluation/development/${round}/labels/${name}.json`;
      const file = labelFileSchema.parse(JSON.parse(readFileSync(path, "utf8")));
      expect(Object.keys(file.ads).filter((id) => !ids.includes(id))).toEqual([]);
    }
  }
});

test("labellers see no contact details or contact persons", () => {
  // Invented test input.
  const text = scrubForLabelling(
    "You know React.\nContact Anna Testsson for questions.\nMail test@example.com or ring 070-000 00 00.",
  );
  expect(text).toContain("You know React.");
  expect(text).not.toMatch(/Anna|Testsson|@|070/);
  const listed = scrubForLabelling(
    "## Vid frågor, kontakta:\nAnna Testsson,\n## Business Manager: Bo Testsson\nBest regards,\nCi Testsson",
  );
  expect(listed).not.toMatch(/Testsson/);
});

test("the labelling guidelines list every skill in the taxonomy", () => {
  const guide = readFileSync("evaluation/LABELLING.md", "utf8");
  expect(
    TAXONOMY.filter((s) => !guide.includes(`\`${s.slug}\`: ${s.name}`)).map((s) => s.slug),
  ).toEqual([]);
});
