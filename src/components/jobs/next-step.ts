"use server";

import { closestSteps, fieldModel } from "@/field/summary";
import { getFieldPayload } from "@/server/field";
import { parseSkillSlugs } from "@/server/skills";

export type NextStep = { skills: { slug: string; name: string }[]; ads: number };

/**
 * The best next step for a stack that matches nothing, by the shared advice rule: the skill that
 * brings most ads over the line, else the two that do together; null when neither brings any.
 */
export async function findNextStep(mySkills: string[]): Promise<NextStep | null> {
  const payload = await getFieldPayload();
  const model = fieldModel(payload, parseSkillSlugs(mySkills));
  const named = (i: number) => ({ slug: payload.skills[i]!.slug, name: payload.skills[i]!.name });
  const single = model.rows[0];
  if (single) return { skills: [named(single.skill)], ads: single.moved };
  const pair = closestSteps(payload, model).pairs[0];
  return pair ? { skills: [named(pair.first), named(pair.second)], ads: pair.ads } : null;
}
