import { z } from "zod";
import { countSchema, monthSchema, skillSlugSchema } from "./core";

export const TREND_STATUSES = ["ok", "gap", "partial"] as const;
export const trendStatusSchema = z.enum(TREND_STATUSES);
export type TrendStatus = z.infer<typeof trendStatusSchema>;

export const trendPointSchema = z.object({
  month: monthSchema,
  status: trendStatusSchema,
  /** `ads`, `totalAds` and `share` are null for a gap: draw it as a gap, never as zero. */
  ads: countSchema.nullable(),
  totalAds: countSchema.nullable(),
  /** All ads of the month before reposts were merged; null for a gap. */
  rawAds: countSchema.nullable(),
  share: z.number().min(0).max(1).nullable(),
  /** Why the month is partial or a gap; null for an ok month. */
  reason: z.string().nullable(),
});
export type TrendPoint = z.infer<typeof trendPointSchema>;

export const trendSeriesSchema = z.object({
  slug: skillSlugSchema,
  name: z.string(),
  points: z.array(trendPointSchema),
});
export type TrendSeries = z.infer<typeof trendSeriesSchema>;

/** Format of the committed aggregate files in `data/trends/`. */
export const trendsFileSchema = z.object({
  version: z.literal(1),
  extractorVersion: z.number().int(),
  months: z.array(
    z.object({
      month: monthSchema,
      status: trendStatusSchema,
      /** Present for partial and gap months. */
      reason: z.string().optional(),
      /** Distinct ads: a repost in the same month counts once. */
      totalAds: countSchema,
      /** Ads before reposts were merged. */
      rawAds: countSchema,
      /** Ads per skill slug; slugs with zero ads may be omitted. */
      skills: z.record(skillSlugSchema, countSchema),
    }),
  ),
});
export type TrendsFile = z.infer<typeof trendsFileSchema>;

/** A calendar quarter, `YYYY-Qn`. */
export const quarterSchema = z.string().regex(/^\d{4}-Q[1-4]$/);

/** Format of `data/trends/hn.json`: Hacker News "Who is hiring?", aggregates only. */
export const hnFileSchema = z.object({
  version: z.literal(1),
  extractorVersion: z.number().int(),
  quarters: z.array(
    z.object({
      quarter: quarterSchema,
      /** Monthly threads pooled in the quarter. */
      threads: countSchema,
      /** Posts counted as ads. */
      ads: countSchema,
      /** Ads per skill slug; slugs with zero ads may be omitted. */
      skills: z.record(skillSlugSchema, countSchema),
    }),
  ),
});
export type HnFile = z.infer<typeof hnFileSchema>;

export const hiringPointSchema = z.object({
  quarter: quarterSchema,
  threads: countSchema,
  /** Posts of the quarter that ask for the skill. */
  ads: countSchema,
  totalAds: countSchema,
  share: z.number().min(0).max(1),
});
export type HiringPoint = z.infer<typeof hiringPointSchema>;

export const hiringSeriesSchema = z.object({
  slug: skillSlugSchema,
  name: z.string(),
  points: z.array(hiringPointSchema),
});
export type HiringSeries = z.infer<typeof hiringSeriesSchema>;
