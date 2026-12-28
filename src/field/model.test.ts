import { describe, expect, it } from "vitest";
import type { FieldPayload } from "../contract/field";
import { fieldModel, summarize } from "./summary";

/**
 * Hand-made input, never shown to anyone. Every ad asks for c, which is owned. Ad 0 also asks for
 * a and b, and either one carries it over; ads 1 and 3 ask for a, ad 2 for b.
 */
const data: FieldPayload = {
  v: 1,
  generatedAt: "2026-01-01T00:00:00.000Z",
  skills: ["a", "b", "c"].map((slug) => ({
    slug,
    name: slug.toUpperCase(),
    category: "languages",
  })),
  ids: ["greenhouse:0", "greenhouse:1", "greenhouse:2", "greenhouse:3"],
  titles: ["0", "1", "2", "3"],
  companies: ["c", "c", "c", "c"],
  sources: [1, 1, 1, 1],
  workplaces: [0, 0, 0, 0],
  offsets: [0, 3, 5, 7, 9],
  skillIndexes: [2, 0, 1, 2, 0, 2, 1, 2, 0],
  halfWeights: [4, 2, 2, 4, 4, 4, 4, 4, 4],
};

describe("rows", () => {
  it("name the one row above that already draws the shared ads", () => {
    const summary = summarize(data, fieldModel(data, ["c"]));
    expect(summary.rows.some((row) => row.drawn < row.moved)).toBe(true);
    for (const [at, row] of summary.rows.entries()) {
      if (row.drawn === row.moved) expect(row.also).toBeNull();
      else expect(row.also).toBe(summary.rows[at - 1]!.name);
    }
  });
});
