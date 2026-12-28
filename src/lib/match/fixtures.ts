/** Test helpers: build field payloads from compact descriptions or a seeded generator. */
import type { Requirement } from "../../contract/core";
import { HALF_WEIGHTS } from "./score";

export function fieldOf(
  slugs: readonly string[],
  ads: [slug: string, requirement: Requirement][][],
) {
  const offsets = [0];
  const skillIndexes: number[] = [];
  const halfWeights: (2 | 3 | 4)[] = [];
  for (const ad of ads) {
    for (const [slug, requirement] of ad) {
      skillIndexes.push(slugs.indexOf(slug));
      halfWeights.push(HALF_WEIGHTS[requirement]);
    }
    offsets.push(skillIndexes.length);
  }
  const skills = slugs.map((slug) => ({
    slug,
    name: slug.toUpperCase(),
    category: "tools" as const,
  }));
  return { skills, offsets, skillIndexes, halfWeights };
}

/** mulberry32: deterministic, so a failing random case can be replayed from its seed. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomAds(
  next: () => number,
  slugs: readonly string[],
  count: number,
  max: number,
) {
  const requirements: Requirement[] = ["required", "unknown", "preferred"];
  return Array.from({ length: count }, () => {
    const size = Math.floor(next() * (max + 1));
    const chosen = new Set<string>();
    while (chosen.size < Math.min(size, slugs.length)) {
      chosen.add(slugs[Math.floor(next() * slugs.length)]!);
    }
    return [...chosen].map((slug): [string, Requirement] => [
      slug,
      requirements[Math.floor(next() * 3)]!,
    ]);
  });
}
