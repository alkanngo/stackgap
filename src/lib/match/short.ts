import { HALF_WEIGHTS, isOver, scoreAd, type AdSkill } from "./score";

/**
 * How many more skills an ad needs to get over the line, taking its heaviest missing ones first:
 * 0 when it is over already.
 */
export function skillsShort(skills: readonly AdSkill[], mine: { has(slug: string): boolean }) {
  const { have, total } = scoreAd(skills, mine);
  const missing = skills
    .filter((s) => !mine.has(s.slug))
    .map((s) => HALF_WEIGHTS[s.requirement])
    .sort((a, b) => b - a);
  let reached = have;
  let added = 0;
  while (!isOver(reached, total) && added < missing.length) reached += missing[added++]!;
  return added;
}
