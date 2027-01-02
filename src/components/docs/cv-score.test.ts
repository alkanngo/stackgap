// The labels and texts of the unit tests here are made up, for tests only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  disagreements,
  labelFaults,
  labelFileSchema,
  reference,
  report,
  type LabelFile,
} from "../../../evaluation/cv/core";
import { OUT, score } from "../../../evaluation/cv/run";

const ids = ["cv-01", "cv-02"];
const file = (labeller: string, one: string[], two: string[] = []): LabelFile => ({
  labeller,
  cvs: {
    "cv-01": one.map((slug) => ({ slug, evidence: slug })),
    "cv-02": two.map((slug) => ({ slug, evidence: slug })),
  },
});
const a = file("a", ["react", "sql"], ["docker"]);
const b = file("b", ["react", "git"], ["docker"]);
const decided = {
  cvs: {
    "cv-01": [
      { slug: "sql", counts: true, reason: "named" },
      { slug: "git", counts: false, reason: "only in an address" },
    ],
  },
};

describe("the CV labels", () => {
  it("refuses unknown slugs and a slug listed twice", () => {
    const parse = (slugs: string[]) => labelFileSchema.safeParse(file("a", slugs)).success;
    expect(parse(["react"])).toBe(true);
    expect(parse(["no-such-skill"])).toBe(false);
    expect(parse(["react", "react"])).toBe(false);
  });

  it("finds evidence across white space, and reports what is not there", () => {
    const label: LabelFile = {
      labeller: "a",
      cvs: { "cv-01": [{ slug: "machine-learning", evidence: "machine learning" }] },
    };
    const texts = new Map([["cv-01", "some machine\n  learning"]]);
    expect(labelFaults(label, ["cv-01"], texts)).toEqual([]);
    expect(labelFaults(label, ["cv-01"], new Map([["cv-01", "machines"]]))).toEqual([
      "labeller a: cv-01 machine-learning: the evidence is not in the text",
    ]);
    expect(labelFaults(label, ids, texts)).toEqual(["labeller a: cv-02 is missing"]);
  });

  it("lists what only one labeller marked", () => {
    expect(disagreements(a, b, ids).map((d) => [d.cv, d.slug, d.markedBy])).toEqual([
      ["cv-01", "git", "b"],
      ["cv-01", "sql", "a"],
    ]);
  });

  it("needs a decision on every disagreement, and on nothing else", () => {
    expect([...reference(a, b, decided, ids).get("cv-01")!.keys()].sort()).toEqual([
      "react",
      "sql",
    ]);
    expect(() => reference(a, b, { cvs: {} }, ids)).toThrow("not adjudicated");
    const stray = { cvs: { "cv-02": [{ slug: "docker", counts: false, reason: "x" }] } };
    expect(() => reference(a, b, stray, ids)).toThrow("not disagreed on");
  });
});

it("scores what was read against the reference, in all and for each language", () => {
  const result = report({
    cvs: [
      { id: "cv-01", language: "sv", producer: "test" },
      { id: "cv-02", language: "en", producer: "test" },
    ],
    a,
    b,
    adjudication: decided,
    predicted: new Map([
      ["cv-01", ["react", "java"]],
      ["cv-02", ["docker"]],
    ]),
    extractorVersion: 1,
    date: "2000-01-01",
  });
  expect(result).toMatchObject({ tp: 2, fp: 1, fn: 1, n: 2 });
  expect(result.precision).toBeCloseTo(2 / 3);
  expect(result.recall).toBeCloseTo(2 / 3);
  expect(result.languages.sv).toMatchObject({ n: 1, tp: 1, fp: 1, fn: 1 });
  expect(result.languages.en).toMatchObject({ n: 1, precision: 1, recall: 1 });
  expect(result.falsePositives).toEqual([{ cv: "cv-01", slug: "java" }]);
  expect(result.misses).toEqual([{ cv: "cv-01", slug: "sql", evidence: "sql" }]);
  // Two of the slugs the two labellers marked are shared, one is each one's own.
  expect(result.agreement).toBeCloseTo(4 / 6);
  expect(result.disagreements).toBe(2);
});

it("publishes what the code reads from the 12 PDFs today", { timeout: 60_000 }, async () => {
  const published = JSON.parse(readFileSync(OUT, "utf8"));
  expect(JSON.parse(JSON.stringify(await score(published.date)))).toEqual(published);
});
