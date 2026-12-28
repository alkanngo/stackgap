/** The field in words and numbers: what the server renders before the dots arrive. */
import type { FieldPayload } from "../contract/field";
import { createFieldIndex, isOver, nextBestSkill, scoreAll } from "../lib/match";
import { buildModel, percent, restGroups, stepCounts, ZONE, type FieldModel } from "./model";

export type AdLine = {
  id: string;
  title: string;
  company: string;
  /** Whole percent, or null without a score. */
  percent: number | null;
  /** How many of the ad's skills are owned, and how many it asks for; null without a score. */
  skills: { matched: number; asked: number } | null;
  /** In a list behind a skill: the percent with that skill added. */
  after?: number;
};

export type SkillName = { slug: string; name: string };

export type SummaryRow = {
  slug: string;
  name: string;
  moved: number;
  /** How many of them this row draws; the rest are drawn in rows above. */
  drawn: number;
  /** The name of the single row above that draws the rest, if there is just one. */
  also: string | null;
};

export type FieldSummary = {
  generatedAt: string;
  owned: string[];
  live: number;
  over: number;
  short: number;
  unscored: number;
  rows: SummaryRow[];
  /** Short ads no row draws, by how many skills they lack. */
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

export function summarize(payload: FieldPayload, model: FieldModel): FieldSummary {
  const rest = restGroups(model);
  return {
    generatedAt: payload.generatedAt,
    owned: model.owned,
    live: model.n,
    over: model.over.length,
    short: model.n - model.over.length - rest.unscored.length,
    unscored: rest.unscored.length,
    rows: model.rows.map((row) => ({
      slug: payload.skills[row.skill]!.slug,
      name: payload.skills[row.skill]!.name,
      moved: row.moved,
      drawn: row.ads.length,
      also: row.also < 0 ? null : payload.skills[model.rows[row.also]!.skill]!.name,
    })),
    rest: { one: rest.one.length, two: rest.two.length, more: rest.more.length },
    steps: stepCounts(model),
    best: bestAds(payload, model, BEST_SHOWN).map((ad) => adLine(payload, model, ad)),
  };
}

export type Closest = {
  /** Two skills that together take ads over the line, most ads first. */
  pairs: { first: number; second: number; ads: number }[];
  /** Short ads that lack the fewest skills, for when no two skills do. */
  ads: { ad: number; missing: number[] }[];
};

/** The nearest step over the line for a stack that no single skill takes there. */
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
  const counts = new Map<number, number>();
  for (let ad = 0; ad < model.n; ad++) {
    if (model.zone[ad] !== ZONE.short || model.need[ad] !== 2) continue;
    const missing = missingOf(ad);
    for (let i = 0; i < missing.length; i++) {
      for (let j = i + 1; j < missing.length; j++) {
        const [a, b] = [missing[i]!, missing[j]!];
        if (!isOver(model.have[ad]! + a.weight + b.weight, model.total[ad]!)) continue;
        const key = Math.min(a.skill, b.skill) * size + Math.max(a.skill, b.skill);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  const pairs = [...counts]
    .sort(([a, x], [b, y]) => y - x || a - b)
    .slice(0, most)
    .map(([key, ads]) => ({ first: Math.floor(key / size), second: key % size, ads }));
  if (pairs.length > 0) return { pairs, ads: [] };
  const short = [...model.zone.keys()]
    .filter((ad) => model.zone[ad] === ZONE.short)
    .sort((a, b) => model.need[a]! - model.need[b]!)
    .slice(0, most);
  return { pairs, ads: short.map((ad) => ({ ad, missing: missingOf(ad).map((m) => m.skill) })) };
}
