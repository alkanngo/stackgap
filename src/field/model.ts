import type { FieldPayload } from "../contract/field";
import { isOver, type FieldIndex, type FieldScores } from "../lib/match";

export const ZONE = { short: 0, over: 1, unscored: 2 } as const;

/** Per ad: half-weight held and half-weight in total. */
export type Scores = { have: Int32Array; total: Int32Array };

export type Lane = { skill: number; ads: number[] };

export type FieldModel = Scores & {
  n: number;
  skillCount: Int32Array;
  zone: Uint8Array;
  /** Fewest skills to add to get over the line; 0 when over or unscored. */
  need: Uint8Array;
  /**
   * Ads one skill short, each in exactly one lane: the first lane is the skill
   * that carries the most of them, the next the most of the rest, and so on.
   */
  lanes: Lane[];
};

/** What the layouts need, from the shared scores: zones, distance to the line, lanes. */
export function buildModel(
  payload: FieldPayload,
  index: FieldIndex,
  scores: FieldScores,
  owned: ReadonlySet<string>,
): FieldModel {
  const n = index.adCount;
  const zone = new Uint8Array(n);
  const need = new Uint8Array(n);
  const carriers = new Map<number, number[]>();
  const oneShort: number[] = [];

  for (let i = 0; i < n; i++) {
    const have = scores.have[i]!;
    const total = index.totals[i]!;
    if (!index.scored[i]) {
      zone[i] = ZONE.unscored;
      continue;
    }
    if (scores.over[i]) {
      zone[i] = ZONE.over;
      continue;
    }
    const missing: { skill: number; weight: number }[] = [];
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      if (!owned.has(payload.skills[skill]!.slug)) {
        missing.push({ skill, weight: payload.halfWeights[k]! });
      }
    }
    missing.sort((a, b) => b.weight - a.weight);
    let reached = have;
    let added = 0;
    while (!isOver(reached, total) && added < missing.length) {
      reached += missing[added++]!.weight;
    }
    need[i] = Math.min(added, 255);
    if (added !== 1) continue;
    oneShort.push(i);
    for (const m of missing) {
      if (!isOver(have + m.weight, total)) continue;
      const list = carriers.get(m.skill);
      if (list) list.push(i);
      else carriers.set(m.skill, [i]);
    }
  }

  const lanes: Lane[] = [];
  const left = new Set(oneShort);
  const slug = (skill: number) => payload.skills[skill]!.slug;
  while (left.size > 0) {
    let best: Lane | undefined;
    for (const [skill, ads] of carriers) {
      const free = ads.filter((i) => left.has(i));
      if (
        !best ||
        free.length > best.ads.length ||
        (free.length === best.ads.length && slug(skill) < slug(best.skill))
      ) {
        best = { skill, ads: free };
      }
    }
    if (!best || best.ads.length === 0) break;
    lanes.push(best);
    carriers.delete(best.skill);
    for (const i of best.ads) left.delete(i);
  }

  return {
    have: scores.have,
    total: index.totals,
    skillCount: index.skillCounts,
    n,
    zone,
    need,
    lanes,
  };
}

/** Ten-point match step, in integers: steps 7 to 9 are exactly the ads over the line. */
export function matchStep(have: number, total: number): number {
  return Math.min(9, Math.floor((10 * have) / total));
}

export function zoneCounts(model: FieldModel) {
  const counts = [0, 0, 0];
  for (const z of model.zone) counts[z]!++;
  return { short: counts[0]!, over: counts[1]!, unscored: counts[2]! };
}

export function stepCounts(model: FieldModel): number[] {
  const counts = new Array<number>(10).fill(0);
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] !== ZONE.unscored) counts[matchStep(model.have[i]!, model.total[i]!)]!++;
  }
  return counts;
}
