import type { FieldPayload } from "../contract/field";
import { isOver, type FieldIndex, type FieldScores } from "../lib/match";

export const ZONE = { short: 0, over: 1, unscored: 2 } as const;

/** Per ad: half-weight held and half-weight in total. */
export type Scores = { have: Int32Array; total: Int32Array };

export const MAX_ROWS = 5;

export type Row = {
  skill: number;
  /** Ads this skill alone would move over the line (the metric stack.moved). */
  moved: number;
  /** The ads drawn in this row: those of `moved` that no row above has drawn. */
  ads: number[];
  /** The one row above that drew the others, or -1 when several did (or none). */
  also: number;
  /** All of `moved`, best first by the order of the ads. */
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
  /** Ads over the line, best match first, then by how many of their skills are owned. */
  over: number[];
  /** For the ads over the line: how many of their skills are owned. */
  matched: Uint8Array;
  /** Set while a change is on its way: the groups as they stood, see `holdModel`. */
  held?: { rest: ReturnType<typeof restGroups> };
  /** Set when drawing it is a change of places only: no dot crosses, nothing is counted. */
  calm?: boolean;
};

/**
 * The model after a change, drawn in the places of the one before it, so that the rows stay as they
 * were read while dots leave them. A dot that has left keeps its place empty (-1): nothing moves up.
 */
export function holdModel(from: FieldModel, to: FieldModel): FieldModel {
  const keep = (ads: number[]) => ads.map((i) => (i >= 0 && to.zone[i] === ZONE.over ? -1 : i));
  const { one, two, more, unscored } = restGroups(from);
  return {
    ...to,
    rows: from.rows.map((row) => ({ ...row, ads: keep(row.ads) })),
    held: { rest: { one: keep(one), two: keep(two), more: keep(more), unscored } },
  };
}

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
    missing.sort((a, b) => b.weight - a.weight);
    let reached = have;
    let added = 0;
    while (!isOver(reached, total) && added < missing.length) {
      reached += missing[added++]!.weight;
    }
    need[i] = Math.min(added, 255);
    if (added !== 1) continue;
    for (const m of missing) {
      if (!isOver(have + m.weight, total)) continue;
      const list = carriers.get(m.skill);
      if (list) list.push(i);
      else carriers.set(m.skill, [i]);
    }
  }
  const matched = new Uint8Array(n);
  for (const i of over) {
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      if (owned.has(payload.skills[payload.skillIndexes[k]!]!.slug)) matched[i]!++;
    }
  }
  // as on the job list; shares are compared by cross-multiplication: no rounding
  over.sort(
    (a, b) =>
      scores.have[b]! * index.totals[a]! - scores.have[a]! * index.totals[b]! ||
      matched[b]! - matched[a]!,
  );

  const slug = (skill: number) => payload.skills[skill]!.slug;
  const ranked = [...carriers].sort(
    ([a, x], [b, y]) =>
      Number(slug(b) === best) - Number(slug(a) === best) ||
      y.length - x.length ||
      (slug(a) < slug(b) ? -1 : 1),
  );
  const drawn = new Uint8Array(n);
  /** The row that drew each ad, counted from 1. */
  const rows: Row[] = [];
  for (const [skill, ads] of ranked) {
    if (rows.length === MAX_ROWS) break;
    const free = ads.filter((i) => !drawn[i]);
    if (free.length === 0) continue;
    const above = new Set(ads.filter((i) => drawn[i]).map((i) => drawn[i]! - 1));
    for (const i of free) drawn[i] = rows.length + 1;
    rows.push({
      skill,
      moved: ads.length,
      ads: free,
      all: ads,
      also: above.size === 1 ? [...above][0]! : -1,
    });
  }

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
    matched,
  };
}

/** A whole percent, rounded down. */
export function percent(model: FieldModel, ad: number): number {
  return Math.floor((100 * model.have[ad]!) / model.total[ad]!);
}

/** The groups under the rows: ads short of the line that no row draws. */
export function restGroups(model: FieldModel): {
  one: number[];
  two: number[];
  more: number[];
  unscored: number[];
} {
  if (model.held) return model.held.rest;
  const drawn = new Uint8Array(model.n);
  for (const row of model.rows) for (const i of row.ads) drawn[i] = 1;
  const one: number[] = [];
  const two: number[] = [];
  const more: number[] = [];
  const unscored: number[] = [];
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] === ZONE.unscored) unscored.push(i);
    else if (model.zone[i] === ZONE.short && !drawn[i]) {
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
