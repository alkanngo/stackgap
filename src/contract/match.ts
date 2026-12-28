import { z } from "zod";
import { countSchema, skillSlugSchema } from "./core";

export const matchResultSchema = z.object({
  /** Half-weight of the ad's skills that the user has. */
  have: countSchema,
  /** Half-weight of all the ad's skills. */
  total: countSchema,
  skillCount: countSchema,
  /** False when the ad has fewer than MIN_SKILLS_FOR_SCORE skills. */
  scored: z.boolean(),
  /** `scored && 10 * have >= 7 * total`. */
  over: z.boolean(),
  /** `have / total` for display only, null when not scored. Never compare it to the line. */
  ratio: z.number().min(0).max(1).nullable(),
});
export type MatchResult = z.infer<typeof matchResultSchema>;

export const NEXT_BEST_BASES = ["line", "gain"] as const;

export const nextBestSkillSchema = z.object({
  slug: skillSlugSchema,
  name: z.string(),
  /** Scored ads that would move from short of the line to over it. */
  adsMoved: countSchema,
  /** Sum over scored ads of the increase in ratio (0..1 per ad). */
  totalGain: z.number().nonnegative(),
  /** `gain` when no skill moves any ad over the line: label it as the largest gain. */
  basis: z.enum(NEXT_BEST_BASES),
});
export type NextBestSkill = z.infer<typeof nextBestSkillSchema>;
