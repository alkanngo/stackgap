/** Chooses the live ad that the match rule is drawn with. */
import { isScored, scoreAd } from "@/lib/match";
import type { LiveAd } from "@/server/live-ads";

/** Lower is better: what the picture can show of the rule with this ad and this stack. */
function rank(ad: LiveAd, mine: ReadonlySet<string>): number[] {
  const { have, over } = scoreAd(ad.skills, mine);
  const held = ad.skills.filter((s) => mine.has(s.slug)).length;
  const classes = new Set(ad.skills.map((s) => s.requirement)).size;
  return [
    // A match with something left over, else anything held, else any scored ad.
    over && held < ad.skills.length && ad.skills.length >= 4 && ad.skills.length <= 6
      ? 0
      : have > 0
        ? 1
        : 2,
    // A sum of at least two terms.
    held >= 2 ? 0 : 1,
    -classes,
    Math.abs(ad.skills.length - 5),
  ];
}

function compare(a: number[], b: number[]) {
  const at = a.findIndex((v, i) => v !== b[i]);
  return at < 0 ? 0 : a[at]! - b[at]!;
}

/**
 * The scored ad that explains the most with `stack`. Ties are settled by id, so the page does not
 * change between two reads of the same data. Null when no live ad has a score.
 */
export function pickExample(ads: readonly LiveAd[], stack: readonly string[]): LiveAd | null {
  const mine = new Set(stack);
  let best: { ad: LiveAd; rank: number[] } | null = null;
  for (const ad of ads) {
    if (!isScored(ad.skills.length)) continue;
    const r = rank(ad, mine);
    const by = best ? compare(r, best.rank) : -1;
    if (by < 0 || (by === 0 && ad.id < best!.ad.id)) best = { ad, rank: r };
  }
  return best && best.ad;
}
