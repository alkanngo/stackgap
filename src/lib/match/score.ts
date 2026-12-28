/**
 * The one scoring rule of the product (SPEC section 2). Pure, integer half-weights, no floats
 * anywhere near the line.
 *
 * Only types are imported from the contract, so this module has no runtime dependency. Each
 * constant is checked against the contract's literal type: changing it there breaks the build here.
 */
import type * as core from "../../contract/core";
import type { MatchResult } from "../../contract/match";

export type { MatchResult };

export const HALF_WEIGHTS = {
  required: 4,
  unknown: 3,
  preferred: 2,
} as const satisfies typeof core.HALF_WEIGHT;
const MIN_SKILLS = 2 satisfies typeof core.MIN_SKILLS_FOR_SCORE;
const NUMERATOR = 7 satisfies typeof core.LINE_NUMERATOR;
const DENOMINATOR = 10 satisfies typeof core.LINE_DENOMINATOR;

export interface AdSkill {
  slug: string;
  requirement: core.Requirement;
}

/** `have` and `total` are half-weights. An ad without weight is never over. */
export function isOver(have: number, total: number): boolean {
  return total > 0 && DENOMINATOR * have >= NUMERATOR * total;
}

export function isScored(skillCount: number): boolean {
  return skillCount >= MIN_SKILLS;
}

export function toResult(have: number, total: number, skillCount: number): MatchResult {
  const scored = isScored(skillCount);
  return {
    have,
    total,
    skillCount,
    scored,
    over: scored && isOver(have, total),
    ratio: scored ? have / total : null,
  };
}

/** Scores one ad. Its skills must be distinct (as `ad_skills` guarantees). */
export function scoreAd(
  skills: readonly AdSkill[],
  mine: { has(slug: string): boolean },
): MatchResult {
  let have = 0;
  let total = 0;
  for (const { slug, requirement } of skills) {
    const weight = HALF_WEIGHTS[requirement];
    total += weight;
    if (mine.has(slug)) have += weight;
  }
  return toResult(have, total, skills.length);
}
