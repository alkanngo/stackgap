import type { FieldPayload } from "../contract/field";
import {
  compareBest,
  compareCandidates,
  countsForAdvice,
  FULL_SKILLS,
  isOver,
  skillEffects,
  weightsShort,
  type FieldIndex,
  type FieldScores,
} from "../lib/match";

export const ZONE = { short: 0, over: 1, unscored: 2 } as const;

/** Per ad: half-weight held and half-weight in total. */
export type Scores = { have: Int32Array; total: Int32Array };

export const MAX_ROWS = 5;

export type Row = {
  skill: number;
  /** Ads naming `FULL_SKILLS` or more that this skill alone would move over the line. */
  moved: number;
  /** Those ads, best first by the order of the ads. */
  all: number[];
};

export type FieldModel = Scores & {
  n: number;
  /** The stack the model was built for. */
  owned: string[];
  skillCount: Int32Array;
  zone: Uint8Array;
  /** Fewest skills to add to get over the line; 0 when over or unscored. */
  need: Uint8Array;
  /** The skills that move most ads, the next best skill first. */
  rows: Row[];
  /** Ads over the line in the order of the best ads (lib/match `compareBest`). */
  over: number[];
};

/** What the layout and the page need, from the shared scores. */
export function buildModel(
  payload: FieldPayload,
  index: FieldIndex,
  scores: FieldScores,
  owned: ReadonlySet<string>,
  best: string | null = null,
): FieldModel {
  const n = index.adCount;
  const zone = new Uint8Array(n);
  const need = new Uint8Array(n);
  const carriers = new Map<number, number[]>();
  const over: number[] = [];

  for (let i = 0; i < n; i++) {
    const have = scores.have[i]!;
    const total = index.totals[i]!;
    if (!index.scored[i]) {
      zone[i] = ZONE.unscored;
      continue;
    }
    if (scores.over[i]) {
      zone[i] = ZONE.over;
      over.push(i);
      continue;
    }
    const missing: { skill: number; weight: number }[] = [];
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      if (!owned.has(payload.skills[skill]!.slug)) {
        missing.push({ skill, weight: payload.halfWeights[k]! });
      }
    }
    const added = weightsShort(
      have,
      total,
      missing.map((m) => m.weight),
    );
    need[i] = Math.min(added, 255);
    // where the ad stands is its own; only a full ad is a reason to learn a skill (§11.4)
    if (added !== 1 || index.skillCounts[i]! < FULL_SKILLS) continue;
    for (const m of missing) {
      if (!isOver(have + m.weight, total)) continue;
      const list = carriers.get(m.skill);
      if (list) list.push(i);
      else carriers.set(m.skill, [i]);
    }
  }
  // the payload comes newest first, and the sort is stable
  const standing = (i: number) => ({
    have: scores.have[i]!,
    total: index.totals[i]!,
    scored: true,
    skillCount: index.skillCounts[i]!,
  });
  over.sort((a, b) => compareBest(standing(a), standing(b)));

  const slug = (skill: number) => payload.skills[skill]!.slug;
  // ties as the report and /methods break them: by total gain, then name
  const effects = skillEffects(index, owned, scores);
  const candidate = (skill: number, ads: number[]) => ({
    slug: slug(skill),
    adsMoved: ads.length,
    totalGain: effects.get(slug(skill))?.totalGain ?? 0,
  });
  const ranked = [...carriers].sort(
    ([a, x], [b, y]) =>
      Number(slug(b) === best) - Number(slug(a) === best) ||
      compareCandidates(candidate(a, x), candidate(b, y)),
  );
  const rows: Row[] = ranked
    .slice(0, MAX_ROWS)
    .map(([skill, ads]) => ({ skill, moved: ads.length, all: ads }));

  return {
    have: scores.have,
    total: index.totals,
    skillCount: index.skillCounts,
    n,
    owned: [...owned],
    zone,
    need,
    rows,
    over,
  };
}

/** The rule of advice (lib/match `countsForAdvice`) for one ad of the model. */
export function advisable(model: FieldModel, ad: number, pair: boolean): boolean {
  const advice = {
    pair,
    matches: model.over.length,
    owned: model.owned.length,
    skillCount: model.skillCount[ad]!,
  };
  return countsForAdvice(model.have[ad]!, advice);
}

/**
 * The ads that the offer of `slugs`, one skill or several, speaks of: those naming `FULL_SKILLS`
 * or more, short of the line, that would be over it with them added. Rings and lists show these.
 */
export function movedBy(payload: FieldPayload, model: FieldModel, slugs: readonly string[]) {
  const added = new Set(slugs);
  const moved: number[] = [];
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] !== ZONE.short || model.skillCount[i]! < FULL_SKILLS) continue;
    let have = model.have[i]!;
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      const slug = payload.skills[payload.skillIndexes[k]!]!.slug;
      if (added.has(slug) && !model.owned.includes(slug)) have += payload.halfWeights[k]!;
    }
    if (isOver(have, model.total[i]!)) moved.push(i);
  }
  return moved;
}

/**
 * For each skill, the ads it alone would take over the line, with what each would then hold; the
 * skill that takes most comes first. Full ads only, as every offer (§11.4).
 */
export function carriers(payload: FieldPayload, model: FieldModel) {
  const owned = new Set(model.owned);
  const by = new Map<number, { ad: number; percent: number }[]>();
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] !== ZONE.short || model.need[i] !== 1) continue;
    if (model.skillCount[i]! < FULL_SKILLS) continue;
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      const have = model.have[i]! + payload.halfWeights[k]!;
      if (owned.has(payload.skills[skill]!.slug) || !isOver(have, model.total[i]!)) continue;
      const entry = { ad: i, percent: Math.floor((100 * have) / model.total[i]!) };
      const list = by.get(skill);
      if (list) list.push(entry);
      else by.set(skill, [entry]);
    }
  }
  const slug = (skill: number) => payload.skills[skill]!.slug;
  return [...by]
    .sort(([a, x], [b, y]) => y.length - x.length || (slug(a) < slug(b) ? -1 : 1))
    .map(([skill, ads]) => ({
      skill,
      ads: ads.sort((a, b) => b.percent - a.percent),
    }));
}

/** For each skill, the ads it alone would bring to one skill short of the line from further away. */
export function closers(payload: FieldPayload, model: FieldModel) {
  const owned = new Set(model.owned);
  const near = new Map<number, number[]>();
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] !== ZONE.short || model.need[i]! <= 1) continue;
    if (model.skillCount[i]! < FULL_SKILLS) continue;
    const missing: { skill: number; weight: number }[] = [];
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      if (!owned.has(payload.skills[skill]!.slug)) {
        missing.push({ skill, weight: payload.halfWeights[k]! });
      }
    }
    for (const m of missing) {
      const others = missing.filter((o) => o !== m).map((o) => o.weight);
      if (weightsShort(model.have[i]! + m.weight, model.total[i]!, others) !== 1) continue;
      const list = near.get(m.skill);
      if (list) list.push(i);
      else near.set(m.skill, [i]);
    }
  }
  // offered only when one of the ads names a skill of the visitor's; all of them are counted
  for (const [skill, ads] of near) {
    if (!ads.some((ad) => advisable(model, ad, false))) near.delete(skill);
  }
  return near;
}

/** A whole percent, rounded down. */
export function percent(model: FieldModel, ad: number): number {
  return Math.floor((100 * model.have[ad]!) / model.total[ad]!);
}

/** The ads not over the line, by how many skills they lack, and those without a score. */
export function restGroups(model: FieldModel) {
  const one: number[] = [];
  const two: number[] = [];
  const more: number[] = [];
  const unscored: number[] = [];
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] === ZONE.unscored) unscored.push(i);
    else if (model.zone[i] === ZONE.short) {
      (model.need[i]! <= 1 ? one : model.need[i] === 2 ? two : more).push(i);
    }
  }
  return { one, two, more, unscored };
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
