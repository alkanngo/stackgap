import { getSql } from "@/db/client";
import type { Skill, SkillCategory } from "@/contract";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { AppError } from "./errors";

export type SkillWithAds = Skill & { ads: number };

const bySlug = new Map<string, Skill>(TAXONOMY.map((s) => [s.slug, s]));

export const MAX_REPORT_SKILLS = 60;

export function findSkill(slug: string): Skill | undefined {
  return bySlug.get(slug);
}

/** Deduplicates and rejects anything that is not a taxonomy slug. */
export function parseSkillSlugs(slugs: readonly string[], max: number = TAXONOMY.length): string[] {
  const unique = [...new Set(slugs)];
  if (unique.length > max) throw new AppError("BAD_USER_INPUT", `At most ${max} skills.`);
  if (unique.some((slug) => !bySlug.has(slug))) {
    throw new AppError("BAD_USER_INPUT", "Unknown skill slug. See the `skills` query.");
  }
  return unique;
}

/** Every tracked skill with the number of live ads asking for it, most asked first. */
export async function listSkills(): Promise<SkillWithAds[]> {
  const sql = getSql();
  return sql<{ slug: string; name: string; category: SkillCategory; ads: number }[]>`
    select s.slug, s.name, s.category, count(a.id)::int as ads
    from skills s
    left join ad_skills k on k.skill_slug = s.slug
    left join ads a on a.id = k.ad_id and a.closed_at is null
    group by s.slug
    order by ads desc, s.slug`;
}
