"use server";

import { closestSteps, FEW, fieldModel } from "@/field/summary";
import { bestStep } from "@/field/offer";
import { getSql } from "@/db/client";
import { toFieldPayload } from "@/server/field";
import { findJobs, matchingAds } from "@/server/jobs";
import { loadLiveAds } from "@/server/live-ads";
import { findSkill, parseSkillSlugs } from "@/server/skills";
import { parseParams, toFilter } from "./params";

export type NextStep = {
  /** None when no one or two skills add an ad to the list. */
  skills: { slug: string; name: string }[];
  /** How many ads the list would then hold, under the same filters. */
  ads: number;
  /** The names of the visitor's own skills. */
  mine: string[];
};

/**
 * The best next step for a list that the visitor's skills leave empty: the front page's rule over
 * the ads that pass the other filters of `search`, and the number the list itself would then hold.
 */
export async function findNextStep(search: string, mySkills: string[]): Promise<NextStep> {
  const filter = toFilter(parseParams(new URLSearchParams(String(search))));
  const slugs = parseSkillSlugs(mySkills);
  const sql = getSql();
  const others = { ...filter, over: null, minMatch: null };
  const [passing, ads] = await Promise.all([
    sql<{ id: string }[]>`select id from (${matchingAds(sql, others, null, false)}) m`,
    loadLiveAds(sql),
  ]);
  const ids = new Set(passing.map((row) => row.id));
  const payload = toFieldPayload(
    ads.filter((ad) => ids.has(ad.id)).sort((a, b) => a.newest - b.newest),
    "",
  );
  const model = fieldModel(payload, slugs);
  const named = (i: number) => ({ slug: payload.skills[i]!.slug, name: payload.skills[i]!.name });
  const singles = model.rows.map((row) => ({ count: row.moved, skills: [named(row.skill)] }));
  const few = (model.rows[0]?.moved ?? 0) < FEW;
  const pairs = (few ? closestSteps(payload, model).pairs : []).map((pair) => ({
    count: pair.ads,
    skills: [named(pair.first), named(pair.second)],
  }));
  // by the taxonomy: no ad left by the filters may name them
  const mine = slugs.map((slug) => findSkill(slug)!.name);
  const best = bestStep([...singles, ...pairs]);
  if (!best) return { skills: [], ads: 0, mine };
  const then = [...slugs, ...best.skills.map((skill) => skill.slug)];
  const { totalCount } = await findJobs({ filter, mySkills: then, first: 0 });
  return { skills: totalCount > 0 ? best.skills : [], ads: totalCount, mine };
}
