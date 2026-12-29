import { describe, expect, it } from "vitest";
import type { Requirement } from "@/contract";
import type { LiveAd } from "@/server/live-ads";
import { pickExample } from "./worked-example";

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
const match = ad(
  "b",
  ["sql", "required"],
  ["git", "unknown"],
  ["java", "preferred"],
  ["docker", "preferred"],
);
const short = ad(
  "a",
  ["sql", "required"],
  ["git", "unknown"],
  ["java", "required"],
  ["docker", "required"],
);

describe("pickExample", () => {
  it("prefers a match that leaves a skill over, then more classes, then the lower id", () => {
    expect(pickExample([short, match], stack)!.id).toBe("b");
    const plain = ad(
      "a",
      ["sql", "required"],
      ["git", "required"],
      ["java", "preferred"],
      ["go", "preferred"],
    );
    expect(pickExample([plain, match], stack)!.id).toBe("b");
    expect(pickExample([{ ...match, id: "z" }, match], stack)!.id).toBe("b");
  });

  it("falls back to an ad with a skill held, then to any scored ad", () => {
    expect(pickExample([short], stack)!.id).toBe("a");
    expect(pickExample([short], [])!.id).toBe("a");
    expect(pickExample([ad("c", ["java", "required"], ["go", "required"]), short], stack)!.id).toBe(
      "a",
    );
  });

  it("has nothing to show when no ad has a score", () => {
    expect(pickExample([ad("d", ["sql", "required"])], stack)).toBeNull();
  });
});
