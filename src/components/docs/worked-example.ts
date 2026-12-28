/** Chooses the live ad that the match rule is explained with. */
import type { Requirement } from "@/contract";
import { HALF_WEIGHTS, isOver, scoreAd } from "@/lib/match";
import type { LiveAd } from "@/server/live-ads";

export interface WorkedExample {
  ad: LiveAd;
  /** The one skill that takes the ad from short of the line to over it. */
  added: string;
}

const classes = (ad: LiveAd) => new Set(ad.skills.map((s) => s.requirement)).size;

/**
 * An ad short of the line with `stack` and over it with one more skill. Ads that show all three
 * requirement classes, and where the stack already holds something, explain the most. Ties are
 * settled by id, so the page does not change between two reads of the same data.
 */
export function pickExample(
  ads: readonly LiveAd[],
  stack: readonly string[],
): WorkedExample | null {
  const mine = new Set(stack);
  let best: (WorkedExample & { rank: number }) | null = null;
  for (const ad of ads) {
    if (ad.skills.length < 4 || ad.skills.length > 6) continue;
    const { have, total, over } = scoreAd(ad.skills, mine);
    if (over || have === 0) continue;
    const added = ad.skills
      .filter((s) => !mine.has(s.slug) && isOver(have + HALF_WEIGHTS[s.requirement], total))
      .sort((a, b) => a.slug.localeCompare(b.slug))[0];
    if (!added) continue;
    const rank = classes(ad) * 10 - Math.abs(ad.skills.length - 5);
    if (!best || rank > best.rank || (rank === best.rank && ad.id < best.ad.id)) {
      best = { ad, added: added.slug, rank };
    }
  }
  return best && { ad: best.ad, added: best.added };
}

const ORDER: Record<Requirement, number> = { required: 0, unknown: 1, preferred: 2 };

/** Held skills first, so that the filled part reaches towards the line. */
export function barOrder(skills: LiveAd["skills"], held: ReadonlySet<string>): LiveAd["skills"] {
  return [...skills].sort(
    (a, b) =>
      Number(held.has(b.slug)) - Number(held.has(a.slug)) ||
      ORDER[a.requirement] - ORDER[b.requirement] ||
      a.slug.localeCompare(b.slug),
  );
}
