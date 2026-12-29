/**
 * The one order of the best ads: over the line first, then match, then most of my skills matched,
 * then newest. So the percentages only fall, and 5 of 5 stands before 2 of 2. /jobs sorts by it in SQL
 * (src/server/jobs.ts), the front page and reports with this comparison.
 */
import { isOver } from "./score";

export interface Standing {
  /** Half-weight held and in total. */
  have: number;
  total: number;
  scored: boolean;
  /** How many of the ad's skills are mine. */
  matched: number;
}

/** 2 over the line, 1 short of it, 0 without a score. */
const tier = (s: Standing) => (!s.scored ? 0 : isOver(s.have, s.total) ? 2 : 1);

/**
 * Negative when `a` comes first. Equal ads return 0: the caller puts the newer one first (the
 * field payload comes newest first, so a stable sort does).
 */
export function compareBest(a: Standing, b: Standing): number {
  return (
    tier(b) - tier(a) ||
    // shares compared by cross-multiplication: no rounding
    (a.scored && b.scored ? b.have * a.total - a.have * b.total : 0) ||
    b.matched - a.matched
  );
}

/** An ad that names this few skills is thin evidence, and lists say so. */
export const namesFew = (skills: number) => skills === 2;
/** The words of that mark. */
export const FEW_WORDS = "asks for only 2 skills";
