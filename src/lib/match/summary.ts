/** Aggregates for reports and for the text alternative of the Field. */
import type { NextBestSkill } from "../../contract/match";
import type * as report from "../../contract/report";
import { nextBestSkill } from "./effects";
import {
  ownedSkills,
  scoreAll,
  type FieldIndex,
  type FieldScores,
  type MatchCounts,
} from "./field";

const BUCKETS = 10 satisfies typeof report.HISTOGRAM_BUCKETS;

/**
 * Scored ads by ratio: bucket `i` holds [i*10 %, (i+1)*10 %), the last also 100 %. Buckets 7 and
 * up are exactly the ads over the line.
 */
export function histogram(index: FieldIndex, scores: FieldScores): number[] {
  const buckets = new Array<number>(BUCKETS).fill(0);
  for (let ad = 0; ad < index.adCount; ad++) {
    if (!index.scored[ad]) continue;
    const bucket = Math.floor((BUCKETS * scores.have[ad]!) / index.totals[ad]!);
    buckets[Math.min(bucket, BUCKETS - 1)]! += 1;
  }
  return buckets;
}

/** Number of ads asking for each skill of `index.skills`, unscored ads included. */
export function skillAdCounts(index: FieldIndex): number[] {
  return index.skills.map((_, s) => index.postingOffsets[s + 1]! - index.postingOffsets[s]!);
}

export interface MatchSummary extends MatchCounts {
  liveAds: number;
  /** How many of the user's skills the data knows. */
  mySkills: number;
  histogram: number[];
  nextBest: NextBestSkill | null;
}

export function summarize(
  index: FieldIndex,
  mine: Iterable<string>,
  scores?: FieldScores,
): MatchSummary {
  const list = [...mine];
  const current = scores ?? scoreAll(index, list);
  return {
    ...current.counts,
    liveAds: index.adCount,
    mySkills: ownedSkills(index, list).size,
    histogram: histogram(index, current),
    nextBest: nextBestSkill(index, list, current),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The summary as plain sentences, for a live region or other text-only output. */
export function describeSummary(summary: MatchSummary): string {
  const { mySkills, scored, over, short, unscored, nextBest } = summary;
  const sentences = [
    `With ${plural(mySkills, "skill", "skills")}, ${over} of ${plural(scored, "scored ad", "scored ads")} ${over === 1 ? "is" : "are"} over the 70 % line and ${short} ${short === 1 ? "is" : "are"} short of it.`,
    `${plural(unscored, "ad has", "ads have")} no score because ${unscored === 1 ? "it lists" : "they list"} fewer than 2 skills.`,
  ];
  if (nextBest?.basis === "line") {
    sentences.push(
      `Next best skill: ${nextBest.name}, which moves ${plural(nextBest.adsMoved, "ad", "ads")} over the line.`,
    );
  } else if (nextBest) {
    sentences.push(
      `No single skill moves an ad over the line. ${nextBest.name} gives the largest gain in match.`,
    );
  } else {
    sentences.push("No further skill would change a score.");
  }
  return sentences.join(" ");
}
