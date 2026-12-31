/** The field in words and numbers: what the server renders before the dots arrive. */
import type { Source } from "../contract/core";
import type { FieldPayload } from "../contract/field";
import { createFieldIndex, FULL_SKILLS, isOver, nextBestSkill, scoreAll } from "../lib/match";
import { bestStep } from "./offer";
import { SOURCE_ORDER } from "./sources";
import { buildModel, percent, restGroups, stepCounts, ZONE, type FieldModel } from "./model";

export type AdLine = {
  id: string;
  title: string;
  company: string;
  /** The ad's language where it is known: an ad that is not in English says so. */
  language?: string | null;
  /** Whole percent, or null without a score. */
  percent: number | null;
  /** How many of the ad's skills are owned, and how many it asks for; null without a score. */
  skills: { matched: number; asked: number } | null;
  /** In a list behind a skill: the percent with that skill added. */
  after?: number;
};

export type SkillName = { slug: string; name: string };

export type SummaryRow = { slug: string; name: string; moved: number };

export type FieldSummary = {
  generatedAt: string;
  owned: string[];
  live: number;
  /** Live ads from each source. */
  sources: Record<Source, number>;
  over: number;
  short: number;
  unscored: number;
  rows: SummaryRow[];
  /** Short ads by how many skills they lack. */
  rest: { one: number; two: number; more: number };
  steps: number[];
  /** The best matches over the line. */
  best: AdLine[];
};

export function adLine(payload: FieldPayload, model: FieldModel, ad: number): AdLine {
  const scored = model.zone[ad] !== ZONE.unscored;
  let matched = 0;
  const [from, to] = [payload.offsets[ad]!, payload.offsets[ad + 1]!];
  for (let k = from; k < to; k++) {
    if (model.owned.includes(payload.skills[payload.skillIndexes[k]!]!.slug)) matched++;
  }
  return {
    id: payload.ids[ad]!,
    title: payload.titles[ad]!,
    company: payload.companies[ad]!,
    language: payload.languageCodes[payload.languages[ad]!] ?? null,
    percent: scored ? percent(model, ad) : null,
    skills: scored ? { matched, asked: to - from } : null,
  };
}

const indexes = new WeakMap<FieldPayload, ReturnType<typeof createFieldIndex>>();
/** The last model of each payload: the fetch makes it ahead of the render that asks for it. */
const made = new WeakMap<FieldPayload, { key: string; model: FieldModel }>();

export function fieldIndex(payload: FieldPayload) {
  let index = indexes.get(payload);
  if (!index) indexes.set(payload, (index = createFieldIndex(payload)));
  return index;
}

/** Scores the payload against a stack. The same steps run on the server and in the browser. */
export function fieldModel(payload: FieldPayload, skills: Iterable<string>): FieldModel {
  const owned = new Set(skills);
  const key = [...owned].sort().join();
  const kept = made.get(payload);
  if (kept?.key === key) return kept.model;
  const index = fieldIndex(payload);
  const scores = scoreAll(index, owned);
  const best = nextBestSkill(index, owned, scores);
  const basis = best?.basis === "line" ? best.slug : null;
  const model = buildModel(payload, index, scores, owned, basis);
  made.set(payload, { key, model });
  return model;
}

export const BEST_SHOWN = 14;

/** The first `n` ads over the line, the same title of the same company only once. */
/** How many ads of one zone have the company and title of `ad`: one row stands for them all. */
export function openings(payload: FieldPayload, model: FieldModel, ad: number): number {
  let n = 0;
  for (let i = 0; i < model.n; i++) {
    if (
      model.zone[i] === model.zone[ad] &&
      payload.titles[i] === payload.titles[ad] &&
      payload.companies[i] === payload.companies[ad]
    )
      n++;
  }
  return n;
}

export function bestAds(payload: FieldPayload, model: FieldModel, n: number): number[] {
  const seen = new Set<string>();
  const best: number[] = [];
  for (const ad of model.over) {
    if (best.length >= n) break;
    const key = `${payload.companies[ad]}\n${payload.titles[ad]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    best.push(ad);
  }
  return best;
}

/**
 * The scored ads short of the line that come nearest to it: by match in whole percent, as it is
 * read, falling; then fewest skills missing; then newest (the payload's order). Each title of a
 * company once. An ad that names none of the stack's skills is not close to it.
 */
export function closestAds(payload: FieldPayload, model: FieldModel, n: number) {
  const owned = new Set(model.owned);
  const short: number[] = [];
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] === ZONE.short && model.have[i]! > 0) short.push(i);
  }
  const percent = (i: number) => Math.floor((100 * model.have[i]!) / model.total[i]!);
  const lacking = (i: number) => {
    let n = 0;
    for (let k = payload.offsets[i]!; k < payload.offsets[i + 1]!; k++) {
      if (!owned.has(payload.skills[payload.skillIndexes[k]!]!.slug)) n++;
    }
    return n;
  };
  short.sort((a, b) => percent(b) - percent(a) || lacking(a) - lacking(b) || a - b);
  const seen = new Set<string>();
  const closest: { ad: number; missing: number[] }[] = [];
  for (const ad of short) {
    if (closest.length >= n) break;
    const key = `${payload.companies[ad]}\n${payload.titles[ad]}`;
    if (seen.has(key)) continue;
    const missing: number[] = [];
    for (let k = payload.offsets[ad]!; k < payload.offsets[ad + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      if (!owned.has(payload.skills[skill]!.slug)) missing.push(skill);
    }
    seen.add(key);
    closest.push({ ad, missing });
  }
  return closest;
}

export function summarize(payload: FieldPayload, model: FieldModel): FieldSummary {
  const rest = restGroups(model);
  return {
    generatedAt: payload.generatedAt,
    owned: model.owned,
    live: model.n,
    sources: Object.fromEntries(
      SOURCE_ORDER.map((source, at) => [source, payload.sources.filter((s) => s === at).length]),
    ) as Record<Source, number>,
    over: model.over.length,
    short: model.n - model.over.length - rest.unscored.length,
    unscored: rest.unscored.length,
    rows: model.rows.map((row) => ({
      slug: payload.skills[row.skill]!.slug,
      name: payload.skills[row.skill]!.name,
      moved: row.moved,
    })),
    rest: { one: rest.one.length, two: rest.two.length, more: rest.more.length },
    steps: stepCounts(model),
    best: bestAds(payload, model, BEST_SHOWN).map((ad) => adLine(payload, model, ad)),
  };
}

export type Closest = {
  /** Two skills that together take ads over the line, most ads first. */
  pairs: { first: number; second: number; ads: number }[];
  /** The closest ads, for when no two skills bring any over the line. */
  ads: { ad: number; missing: number[] }[];
};

/** A single skill that brings fewer ads than this is a poor next step on its own. */
export const FEW = 5;

/**
 * The step the front page names for this stack: the single skills and, where the best of them
 * moves fewer than FEW ads, the pairs; of those the one that moves most (`bestStep`).
 */
export function offeredStep(
  payload: FieldPayload,
  model: FieldModel,
): { count: number; skills: number[] } | undefined {
  const singles = model.rows.map((row) => ({ count: row.moved, skills: [row.skill] }));
  const pairs =
    (model.rows[0]?.moved ?? 0) < FEW
      ? closestSteps(payload, model).pairs.map((pair) => ({
          count: pair.ads,
          skills: [pair.first, pair.second],
        }))
      : [];
  return bestStep([...singles, ...pairs]);
}

/** The next step over the line for a stack that no single skill takes far. */
export function closestSteps(payload: FieldPayload, model: FieldModel, most = 5): Closest {
  const owned = new Set(model.owned);
  const missingOf = (ad: number) => {
    const missing: { skill: number; weight: number }[] = [];
    for (let k = payload.offsets[ad]!; k < payload.offsets[ad + 1]!; k++) {
      const skill = payload.skillIndexes[k]!;
      if (!owned.has(payload.skills[skill]!.slug)) {
        missing.push({ skill, weight: payload.halfWeights[k]! });
      }
    }
    return missing;
  };
  const size = payload.skills.length;
  const keyOf = (a: number, b: number) => Math.min(a, b) * size + Math.max(a, b);
  /** Ads that need both skills of a pair. */
  const both = new Map<number, number>();
  /** Ads that one skill alone takes over, and those that either of two would. */
  const alone = new Array<number>(size).fill(0);
  const either = new Map<number, number>();
  /** Pairs that bring over an ad that already asks for something the visitor has. */
  const near = new Set<number>();
  const add = (map: Map<number, number>, key: number) => map.set(key, (map.get(key) ?? 0) + 1);
  for (let ad = 0; ad < model.n; ad++) {
    if (model.zone[ad] !== ZONE.short || model.need[ad]! > 2) continue;
    if (model.skillCount[ad]! < FULL_SKILLS) continue;
    const missing = missingOf(ad);
    const enough = missing.filter((m) => isOver(model.have[ad]! + m.weight, model.total[ad]!));
    enough.forEach((a, i) => {
      alone[a.skill]!++;
      for (const b of enough.slice(i + 1)) add(either, keyOf(a.skill, b.skill));
    });
    // and by two that neither does alone, however else it may be reached
    for (let i = 0; i < missing.length; i++) {
      for (let j = i + 1; j < missing.length; j++) {
        const [a, b] = [missing[i]!, missing[j]!];
        if (enough.includes(a) || enough.includes(b)) continue;
        if (!isOver(model.have[ad]! + a.weight + b.weight, model.total[ad]!)) continue;
        add(both, keyOf(a.skill, b.skill));
        if (model.have[ad]! > 0) near.add(keyOf(a.skill, b.skill));
      }
    }
  }
  // a pair is worth naming when it takes ads that neither skill takes alone, and more of them
  // than the best single skill
  const single = Math.max(0, ...alone);
  const pairs = [...both]
    .map(([key, together]) => {
      const [first, second] = [Math.floor(key / size), key % size];
      const ads = together + alone[first]! + alone[second]! - (either.get(key) ?? 0);
      return { key, first, second, ads };
    })
    // offered only when one of the ads it brings over names a skill of the visitor's; the number
    // and the rank are all the ads it brings over. A skill alone only ever takes such ads.
    .filter(
      (pair) =>
        pair.ads > single &&
        (owned.size === 0 || near.has(pair.key) || alone[pair.first]! + alone[pair.second]! > 0),
    )
    .sort((a, b) => b.ads - a.ads || a.key - b.key)
    .slice(0, most)
    .map(({ first, second, ads }) => ({ first, second, ads }));
  return { pairs, ads: pairs.length > 0 ? [] : closestAds(payload, model, most) };
}
