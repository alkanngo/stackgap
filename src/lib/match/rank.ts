/**
 * The one order of the best ads. Ads over the line come first, and among them those that name
 * `FULL_SKILLS` skills or more: 2 of 2 says little, so it never leads. Each group, and the ads
 * below the line, go by match, then by how much of my skills they use (the weight held). Equal
 * ads: the newer first. /jobs sorts by this in SQL (src/server/jobs.ts); the field and reports
 * call this comparison.
 */
import { isOver } from "./score";

/** An ad over the line that names fewer skills than this comes after those that name as many. */
export const FULL_SKILLS = 4;

export interface Standing {
  /** Half-weight held and in total. */
  have: number;
  total: number;
  scored: boolean;
  /** How many skills the ad names. */
  skillCount: number;
}

/** Over the line: 3 naming enough skills, else 2. Then 1 short of it, 0 without a score. */
const tier = (s: Standing) =>
  !s.scored ? 0 : !isOver(s.have, s.total) ? 1 : s.skillCount >= FULL_SKILLS ? 3 : 2;

/**
 * Negative when `a` comes first. Equal ads return 0: the caller puts the newer one first (the
 * field payload comes newest first, so a stable sort does).
 */
export function compareBest(a: Standing, b: Standing): number {
  const byTier = tier(b) - tier(a);
  if (byTier !== 0) return byTier;
  const held = b.have - a.have;
  if (!a.scored) return held;
  // shares compared by cross-multiplication: no rounding
  return b.have * a.total - a.have * b.total || held;
}
