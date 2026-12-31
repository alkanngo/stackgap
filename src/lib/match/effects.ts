/**
 * What one more skill would change. Everything walks the inverted index, so only ads that ask for
 * a skill are touched: all candidates together cost one pass over the (ad, skill) pairs.
 */
import type { NextBestSkill } from "../../contract/match";
import { countsForAdvice } from "./advice";
import { ownedSkills, scoreAll, type FieldIndex, type FieldScores } from "./field";
import { isOver } from "./score";

export type { NextBestSkill };

/** Total gains are float sums of ratios; closer than this they count as tied. */
const GAIN_EPSILON = 1e-9;

export interface SkillEffect {
  /** Scored ads that would move from short of the line to over it. */
  adsMoved: number;
  /** Sum over scored ads of the increase in ratio. */
  totalGain: number;
}

export interface SkillPreview extends SkillEffect {
  slug: string;
  /** Indexes of the ads that would cross up, ascending. */
  crossing: Int32Array;
}

function effectOf(
  index: FieldIndex,
  scores: FieldScores,
  skill: number,
  owned: number,
  onCross?: (ad: number) => void,
): SkillEffect {
  const { totals, scored, postingOffsets, postingAds, postingWeights } = index;
  let adsMoved = 0;
  let totalGain = 0;
  for (let k = postingOffsets[skill]!; k < postingOffsets[skill + 1]!; k++) {
    const ad = postingAds[k]!;
    const advice = {
      pair: false,
      matches: scores.counts.over,
      owned,
      skillCount: index.skillCounts[ad]!,
    };
    if (!scored[ad] || !countsForAdvice(scores.have[ad]!, advice)) continue;
    const weight = postingWeights[k]!;
    totalGain += weight / totals[ad]!;
    if (!scores.over[ad] && isOver(scores.have[ad]! + weight, totals[ad]!)) {
      adsMoved += 1;
      onCross?.(ad);
    }
  }
  return { adsMoved, totalGain };
}

/**
 * The effect of learning `slug`. Owned and unknown slugs change nothing. `scores`, when given,
 * must be `scoreAll(index, mine)`.
 */
export function previewSkill(
  index: FieldIndex,
  mine: Iterable<string>,
  slug: string,
  scores?: FieldScores,
): SkillPreview {
  const owned = [...mine];
  const skill = index.indexBySlug.get(slug);
  if (skill === undefined || ownedSkills(index, owned).has(skill)) {
    return { slug, adsMoved: 0, totalGain: 0, crossing: new Int32Array(0) };
  }
  const crossing: number[] = [];
  const current = scores ?? scoreAll(index, owned);
  const effect = effectOf(index, current, skill, owned.length, (ad) => crossing.push(ad));
  return { slug, ...effect, crossing: Int32Array.from(crossing) };
}

/** Effect of every skill the user lacks, keyed by slug. `scores` as in `previewSkill`. */
export function skillEffects(
  index: FieldIndex,
  mine: Iterable<string>,
  scores?: FieldScores,
): Map<string, SkillEffect> {
  const list = [...mine];
  const owned = ownedSkills(index, list);
  const current = scores ?? scoreAll(index, list);
  const effects = new Map<string, SkillEffect>();
  index.skills.forEach((skill, s) => {
    if (!owned.has(s)) effects.set(skill.slug, effectOf(index, current, s, list.length));
  });
  return effects;
}

/** Most ads moved over the line, then largest total gain, then slug A-Z. */
export function compareCandidates(
  a: Pick<NextBestSkill, "slug" | "adsMoved" | "totalGain">,
  b: Pick<NextBestSkill, "slug" | "adsMoved" | "totalGain">,
): number {
  if (a.adsMoved !== b.adsMoved) return b.adsMoved - a.adsMoved;
  if (Math.abs(a.totalGain - b.totalGain) > GAIN_EPSILON) return b.totalGain - a.totalGain;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** The unowned skills that move the most ads over the line, each on its own; none moves none. */
export function topNextSkills(
  index: FieldIndex,
  mine: Iterable<string>,
  limit: number,
  scores?: FieldScores,
): NextBestSkill[] {
  const names = new Map(index.skills.map((skill) => [skill.slug, skill.name]));
  return [...skillEffects(index, mine, scores)]
    .filter(([, effect]) => effect.adsMoved > 0)
    .map(([slug, effect]) => ({ slug, name: names.get(slug)!, ...effect, basis: "line" as const }))
    .sort(compareCandidates)
    .slice(0, limit);
}

/**
 * The unowned skill that moves the most ads over the line. When none moves any, the one with the
 * largest total gain, with `basis: "gain"`. Null when no skill would change any score.
 * `scores` as in `previewSkill`.
 */
export function nextBestSkill(
  index: FieldIndex,
  mine: Iterable<string>,
  scores?: FieldScores,
): NextBestSkill | null {
  const names = new Map(index.skills.map((skill) => [skill.slug, skill.name]));
  let best: NextBestSkill | null = null;
  for (const [slug, effect] of skillEffects(index, mine, scores)) {
    if (effect.totalGain === 0) continue;
    const candidate: NextBestSkill = {
      slug,
      name: names.get(slug)!,
      ...effect,
      basis: effect.adsMoved > 0 ? "line" : "gain",
    };
    if (!best || compareCandidates(candidate, best) < 0) best = candidate;
  }
  return best;
}
