import { describe, expect, it } from "vitest";
import type { Requirement } from "@/contract";
import { scoreAd } from "@/lib/match";
import type { LiveAd } from "@/server/live-ads";
import { barOrder, pickExample } from "./worked-example";

const ad = (id: string, ...skills: [slug: string, requirement: Requirement][]): LiveAd => ({
  id,
  newest: 0,
  title: "A role",
  company: "A company",
  source: "platsbanken",
  workplace: "onsite",
  skills: skills.map(([slug, requirement]) => ({ slug, requirement })),
});

const stack = ["sql", "git"];
const mixed = ad(
  "b",
  ["sql", "required"],
  ["git", "unknown"],
  ["java", "required"],
  ["docker", "preferred"],
);

describe("pickExample", () => {
  it("finds an ad that one skill takes over the line, and names that skill", () => {
    const found = pickExample([mixed], stack)!;
    expect(found.added).toBe("java");
    expect(scoreAd(found.ad.skills, new Set(stack)).over).toBe(false);
    expect(scoreAd(found.ad.skills, new Set([...stack, found.added])).over).toBe(true);
  });

  it("prefers the ad with more requirement classes, then the lower id", () => {
    const plain = ad(
      "a",
      ["sql", "required"],
      ["git", "required"],
      ["java", "required"],
      ["docker", "required"],
    );
    expect(pickExample([plain, mixed], stack)!.ad.id).toBe("b");
    expect(pickExample([{ ...mixed, id: "z" }, mixed], stack)!.ad.id).toBe("b");
  });

  it("has nothing to show when no ad fits", () => {
    const over = ad(
      "c",
      ["sql", "required"],
      ["git", "required"],
      ["java", "preferred"],
      ["go", "preferred"],
    );
    expect(pickExample([over], [...stack, "java"])).toBeNull();
    expect(pickExample([mixed], [])).toBeNull();
  });
});

describe("barOrder", () => {
  it("puts held skills first, heaviest first", () => {
    expect(barOrder(mixed.skills, new Set(stack)).map((s) => s.slug)).toEqual([
      "sql",
      "git",
      "java",
      "docker",
    ]);
  });
});
