import { z } from "zod";

export const SOURCES = ["platsbanken", "greenhouse", "ashby"] as const;
export const sourceSchema = z.enum(SOURCES);
export type Source = z.infer<typeof sourceSchema>;

export const REQUIREMENTS = ["required", "preferred", "unknown"] as const;
export const requirementSchema = z.enum(REQUIREMENTS);
export type Requirement = z.infer<typeof requirementSchema>;

/** Twice the spec weights (2, 1, 1.5) so that all scoring stays in integers. */
export const HALF_WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const satisfies Record<
  Requirement,
  number
>;
export type HalfWeight = (typeof HALF_WEIGHT)[Requirement];

/** An ad with fewer skills than this has no score. */
export const MIN_SKILLS_FOR_SCORE = 2;
/** Over the line: `LINE_DENOMINATOR * have >= LINE_NUMERATOR * total`. */
export const LINE_NUMERATOR = 7;
export const LINE_DENOMINATOR = 10;

export const WORKPLACES = ["onsite", "hybrid", "remote", "unknown"] as const;
export const workplaceSchema = z.enum(WORKPLACES);
export type Workplace = z.infer<typeof workplaceSchema>;

export const SKILL_CATEGORIES = [
  "languages",
  "frontend",
  "backend",
  "data",
  "databases",
  "cloud",
  "devops",
  "mobile",
  "testing",
  "ai-ml",
  "security",
  "tools",
] as const;
export const skillCategorySchema = z.enum(SKILL_CATEGORIES);
export type SkillCategory = z.infer<typeof skillCategorySchema>;

export const skillSlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const skillSchema = z.object({
  slug: skillSlugSchema,
  name: z.string().min(1),
  category: skillCategorySchema,
});
export type Skill = z.infer<typeof skillSchema>;

/** UTC instant, ISO 8601 (`2026-01-31T12:00:00Z`). */
export const instantSchema = z.iso.datetime({ offset: true });
/** Calendar month, `YYYY-MM`. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const countSchema = z.number().int().nonnegative();
