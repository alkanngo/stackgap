import { HALF_WEIGHTS, isOver, scoreAd, type AdSkill } from "./score";

/**
 * The groups of the ads short of the line, far to near: key, how many skills each lacks, and the
 * word that says it of a distance. Two parts, so that a narrow head breaks between them only.
 */
export const SHORT_GROUPS = [
  ["more", "3 or more", "away"],
  ["two", "2 skills", "away"],
  ["one", "1 skill", "away"],
] as const;

/** How many of the missing weights, heaviest first, take `have` of `total` over the line. */
export function weightsShort(have: number, total: number, missing: number[]) {
  missing.sort((a, b) => b - a);
  let reached = have;
  let added = 0;
  while (!isOver(reached, total) && added < missing.length) reached += missing[added++]!;
  return added;
}

/**
 * How many more skills an ad needs to get over the line, taking its heaviest missing ones first:
 * 0 when it is over already.
 */
export function skillsShort(skills: readonly AdSkill[], mine: { has(slug: string): boolean }) {
  const { have, total } = scoreAd(skills, mine);
  const missing = skills.filter((s) => !mine.has(s.slug)).map((s) => HALF_WEIGHTS[s.requirement]);
  return weightsShort(have, total, missing);
}
