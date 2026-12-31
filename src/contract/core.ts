import { z } from "zod";

/** New sources are appended: a payload names a source by its place in this list. */
export const SOURCES = ["platsbanken", "greenhouse", "ashby", "lever"] as const;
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

/** The part of the world a known place lies in; a place with no area is unknown. */
export const AREAS = ["north-america", "europe", "asia-pacific", "elsewhere"] as const;
export const areaSchema = z.enum(AREAS);
export type Area = z.infer<typeof areaSchema>;

/** What a visitor can choose. Europe includes Sweden; worldwide is every ad. */
export const REGIONS = [
  "worldwide",
  "north-america",
  "europe",
  "sweden",
  "asia-pacific",
  "remote",
] as const;
export const regionSchema = z.enum(REGIONS);
export type Region = z.infer<typeof regionSchema>;

/** The values stored in `live_ads.regions`. Worldwide is every row, so it is not stored. */
export const LIVE_REGIONS = [
  "north-america",
  "europe",
  "sweden",
  "asia-pacific",
  "remote",
  "elsewhere",
  "unknown",
] as const;
export const liveRegionSchema = z.enum(LIVE_REGIONS);
export type LiveRegion = z.infer<typeof liveRegionSchema>;

/** One place of an ad. All null is not a place: an ad with no known place has no locations. */
export const adLocationSchema = z.object({
  city: z.string().min(1).nullable(),
  /** State, province or county. */
  region: z.string().min(1).nullable(),
  /** ISO 3166-1 alpha-2, upper case. */
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  /** Null is unknown. An area can be known when the country is not ("Remote, Europe"). */
  area: areaSchema.nullable(),
});
export type AdLocation = z.infer<typeof adLocationSchema>;

/** A place of a live ad, with the link of the posting that names it. */
export const liveLocationSchema = adLocationSchema.extend({
  url: z.url({ protocol: /^https?$/ }),
});
export type LiveLocation = z.infer<typeof liveLocationSchema>;

/** The live set's window: ads published in the `days` days up to `until`. */
export const liveWindowSchema = z.object({
  days: countSchema,
  since: instantSchema,
  until: instantSchema,
});
export type LiveWindow = z.infer<typeof liveWindowSchema>;
