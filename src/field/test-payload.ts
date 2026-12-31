/** Input for unit tests only: a payload of made-up shape, never shown in the product. */
import type { FieldPayload } from "../contract/field";

export function syntheticPayload(ads: number, skills = 40): FieldPayload {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const offsets = [0];
  const skillIndexes: number[] = [];
  const halfWeights: (2 | 3 | 4)[] = [];
  for (let i = 0; i < ads; i++) {
    const own = new Set<number>();
    // a share of ads has one skill or none, and the first skills are the common ones
    for (let k = random(9); k > 0; k--) own.add(Math.min(random(skills), random(skills)));
    for (const skill of own) {
      skillIndexes.push(skill);
      halfWeights.push(([2, 3, 4] as const)[random(3)]!);
    }
    offsets.push(skillIndexes.length);
  }
  const range = Array.from({ length: ads }, (_, i) => i);
  return {
    v: 2,
    generatedAt: "2026-01-01T00:00:00Z",
    skills: Array.from({ length: skills }, (_, i) => ({
      slug: `s${i}`,
      name: `Skill ${i}`,
      category: "tools",
    })),
    ids: range.map((i) => `ashby:${i}`),
    titles: range.map((i) => `Test ad ${i}`),
    companies: range.map(() => "Test company"),
    sources: range.map(() => 2),
    workplaces: range.map(() => 3),
    regions: range.map(() => 16),
    languageCodes: ["en"],
    languages: range.map(() => 0),
    window: { days: 45, since: "2025-11-17T00:00:00Z", until: "2026-01-01T00:00:00Z" },
    offsets,
    skillIndexes,
    halfWeights,
  };
}
