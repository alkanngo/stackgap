/** Scoring over the columnar `FieldPayload`, held in typed arrays. */
import type { Skill } from "../../contract/core";
import type { FieldPayload } from "../../contract/field";
import type { MatchResult } from "../../contract/match";
import { isOver, isScored, toResult } from "./score";

/** Built once per payload; everything that depends on "my skills" reads from it. */
export interface FieldIndex {
  adCount: number;
  scoredCount: number;
  skills: readonly Skill[];
  indexBySlug: ReadonlyMap<string, number>;
  /** Half-weight of all skills of each ad. */
  totals: Int32Array;
  skillCounts: Int32Array;
  /** 1 when the ad has enough skills to be scored. */
  scored: Uint8Array;
  /**
   * Inverted index: skill `s` is asked for by `postingAds[postingOffsets[s] ..
   * postingOffsets[s + 1]]` with the half-weight at the same position of `postingWeights`.
   */
  postingOffsets: Int32Array;
  postingAds: Int32Array;
  postingWeights: Uint8Array;
}

export type FieldSkills = Pick<FieldPayload, "skills" | "offsets" | "skillIndexes" | "halfWeights">;

export function createFieldIndex(payload: FieldSkills): FieldIndex {
  const { skills, offsets, skillIndexes, halfWeights } = payload;
  const adCount = offsets.length - 1;
  const totals = new Int32Array(adCount);
  const skillCounts = new Int32Array(adCount);
  const scored = new Uint8Array(adCount);
  const postingOffsets = new Int32Array(skills.length + 1);
  let scoredCount = 0;

  for (const s of skillIndexes) postingOffsets[s + 1]! += 1;
  for (let s = 0; s < skills.length; s++) postingOffsets[s + 1]! += postingOffsets[s]!;

  const next = postingOffsets.slice(0, skills.length);
  const postingAds = new Int32Array(skillIndexes.length);
  const postingWeights = new Uint8Array(skillIndexes.length);
  for (let ad = 0; ad < adCount; ad++) {
    const start = offsets[ad]!;
    const end = offsets[ad + 1]!;
    let total = 0;
    for (let k = start; k < end; k++) {
      const at = next[skillIndexes[k]!]!++;
      postingAds[at] = ad;
      postingWeights[at] = halfWeights[k]!;
      total += halfWeights[k]!;
    }
    totals[ad] = total;
    skillCounts[ad] = end - start;
    if (isScored(end - start)) {
      scored[ad] = 1;
      scoredCount += 1;
    }
  }

  return {
    adCount,
    scoredCount,
    skills,
    indexBySlug: new Map(skills.map((skill, i) => [skill.slug, i])),
    totals,
    skillCounts,
    scored,
    postingOffsets,
    postingAds,
    postingWeights,
  };
}

export interface MatchCounts {
  scored: number;
  unscored: number;
  over: number;
  short: number;
}

export interface FieldScores {
  /** Half-weight held, per ad (also filled for unscored ads). */
  have: Int32Array;
  /** 1 when the ad is scored and over the line. */
  over: Uint8Array;
  counts: MatchCounts;
}

/** Indexes (into `index.skills`) of the slugs the payload knows. Unknown slugs match nothing. */
export function ownedSkills(index: FieldIndex, mine: Iterable<string>): Set<number> {
  const owned = new Set<number>();
  for (const slug of mine) {
    const s = index.indexBySlug.get(slug);
    if (s !== undefined) owned.add(s);
  }
  return owned;
}

export function scoreAll(index: FieldIndex, mine: Iterable<string>): FieldScores {
  const { adCount, totals, scored, postingOffsets, postingAds, postingWeights } = index;
  const have = new Int32Array(adCount);
  for (const s of ownedSkills(index, mine)) {
    for (let k = postingOffsets[s]!; k < postingOffsets[s + 1]!; k++) {
      have[postingAds[k]!]! += postingWeights[k]!;
    }
  }
  const over = new Uint8Array(adCount);
  let overCount = 0;
  for (let ad = 0; ad < adCount; ad++) {
    if (scored[ad] && isOver(have[ad]!, totals[ad]!)) {
      over[ad] = 1;
      overCount += 1;
    }
  }
  return {
    have,
    over,
    counts: {
      scored: index.scoredCount,
      unscored: adCount - index.scoredCount,
      over: overCount,
      short: index.scoredCount - overCount,
    },
  };
}

/** What `scoreAd` would return for ad `ad`, read from already computed scores. */
export function adResult(index: FieldIndex, scores: FieldScores, ad: number): MatchResult {
  return toResult(scores.have[ad]!, index.totals[ad]!, index.skillCounts[ad]!);
}
