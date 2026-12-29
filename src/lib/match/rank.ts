/**
 * The one order of the best ads: over the line first, then most of my skills matched, then match,
 * then newest. So 5 of 6 at 85% stands before 2 of 2 at 100%. /jobs sorts by it in SQL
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
    b.matched - a.matched ||
    // shares compared by cross-multiplication: no rounding
    (a.scored && b.scored ? b.have * a.total - a.have * b.total : 0)
  );
}

/** An ad that names this few skills is thin evidence, and lists say so. */
export const namesFew = (skills: number) => skills === 2;

/** The quiet heading of a group of ads with this many of my skills. */
export const groupName = (matched: number) =>
  matched === 0 ? "None of your skills" : `${matched} of your skills`;

/**
 * The headings to show above each ad of a list in the order of `compareBest`, so that the order can
 * be seen: a group for each count of my skills, those short of the line under a heading of their
 * own, and the ads without a score last. Read from the whole list, a page break adds none.
 */
export function headingsFor(ranked: readonly Standing[]): string[][] {
  let group = "";
  let below = false;
  return ranked.map((s) => {
    const at = tier(s);
    const key = at === 0 ? "none" : `${at}:${s.matched}`;
    if (key === group) return [];
    group = key;
    if (at === 0) return ["No score"];
    const first = at === 1 && !below;
    below ||= first;
    return first ? ["Short of the line", groupName(s.matched)] : [groupName(s.matched)];
  });
}
