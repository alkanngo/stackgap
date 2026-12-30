/**
 * The one order of the best ads. Ads over the line come first, by how much of my skills they use
 * (the weight held), then by match, so that 2 of 2 does not stand before 5 of 6. Below the line
 * the match decides, then the weight held. Equal ads: the newer first. /jobs sorts by this in SQL
 * (src/server/jobs.ts); the field and reports call this comparison.
 */
import { isOver } from "./score";

export interface Standing {
  /** Half-weight held and in total. */
  have: number;
  total: number;
  scored: boolean;
}

/** 2 over the line, 1 short of it, 0 without a score. */
const tier = (s: Standing) => (!s.scored ? 0 : isOver(s.have, s.total) ? 2 : 1);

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
  const share = b.have * a.total - a.have * b.total;
  return tier(a) === 2 ? held || share : share || held;
}
