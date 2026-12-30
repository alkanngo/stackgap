"use server";

import { closestSteps, fieldModel } from "@/field/summary";
import { getFieldPayload } from "@/server/field";
import { parseSkillSlugs } from "@/server/skills";

export type NextStep = {
  /** None when no one or two skills bring an ad over the line. */
  skills: { slug: string; name: string }[];
  ads: number;
  /** The names of the visitor's own skills. */
  mine: string[];
};

/**
 * The best next step for a stack that matches nothing, by the shared advice rule: the skill that
 * brings most ads over the line, else the two that do together.
 */
export async function findNextStep(mySkills: string[]): Promise<NextStep> {
  const payload = await getFieldPayload();
  const slugs = parseSkillSlugs(mySkills);
  const model = fieldModel(payload, slugs);
  const mine = slugs.map((slug) => payload.skills.find((s) => s.slug === slug)?.name ?? slug);
  const named = (i: number) => ({ slug: payload.skills[i]!.slug, name: payload.skills[i]!.name });
  const single = model.rows[0];
  if (single) return { skills: [named(single.skill)], ads: single.moved, mine };
  const pair = closestSteps(payload, model).pairs[0];
  return pair
    ? { skills: [named(pair.first), named(pair.second)], ads: pair.ads, mine }
    : { skills: [], ads: 0, mine };
}
