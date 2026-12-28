import { describe, expect, test } from "vitest";
import { SKILL_CATEGORIES, skillSchema } from "@/contract";
import { TAXONOMY } from "./taxonomy";

describe("taxonomy", () => {
  test("has at least 150 valid skills with unique slugs and names", () => {
    expect(TAXONOMY.length).toBeGreaterThanOrEqual(150);
    for (const skill of TAXONOMY) expect(skillSchema.safeParse(skill).success).toBe(true);
    expect(new Set(TAXONOMY.map((s) => s.slug)).size).toBe(TAXONOMY.length);
    expect(new Set(TAXONOMY.map((s) => s.name.toLowerCase())).size).toBe(TAXONOMY.length);
  });

  test("covers every category", () => {
    expect(new Set(TAXONOMY.map((s) => s.category))).toEqual(new Set(SKILL_CATEGORIES));
  });
});
