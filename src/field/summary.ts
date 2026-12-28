/** The field in words and numbers: what the server renders before the dots arrive. */
import type { FieldPayload } from "../contract/field";
import { createFieldIndex, nextBestSkill, scoreAll } from "../lib/match";
import { buildModel, percent, restGroups, stepCounts, ZONE, type FieldModel } from "./model";

export type AdLine = {
  id: string;
  title: string;
  company: string;
  /** Whole percent, or null without a score. */
  percent: number | null;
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
  return {
    id: payload.ids[ad]!,
    title: payload.titles[ad]!,
    company: payload.companies[ad]!,
    percent: model.zone[ad] === ZONE.unscored ? null : percent(model, ad),
  };
}

/** Scores the payload against a stack. The same steps run on the server and in the browser. */
export function fieldModel(payload: FieldPayload, skills: Iterable<string>): FieldModel {
  const owned = new Set(skills);
  const index = createFieldIndex(payload);
  const scores = scoreAll(index, owned);
  const best = nextBestSkill(index, owned, scores);
  return buildModel(payload, index, scores, owned, best?.basis === "line" ? best.slug : null);
}

export const BEST_SHOWN = 14;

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
    best: model.over.slice(0, BEST_SHOWN).map((ad) => adLine(payload, model, ad)),
  };
}
