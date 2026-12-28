import { z } from "zod";
import { countSchema, instantSchema, skillSchema } from "./core";
import { nextBestSkillSchema } from "./match";

export const REPORT_VERSION = 1;
/** Bucket `i` holds scored ads with ratio in [i*10 %, (i+1)*10 %); the last also holds 100 %. */
export const HISTOGRAM_BUCKETS = 10;

/** Everything `/r/[id]` shows. Stored once and never recomputed. */
export const reportPayloadSchema = z
  .object({
    version: z.literal(REPORT_VERSION),
    /** When the newest data in this report was fetched. */
    dataDate: instantSchema,
    /** The skills the report was made for, with the number of live ads asking for each. */
    skills: z.array(skillSchema.extend({ ads: countSchema })),
    counts: z.object({
      scored: countSchema,
      unscored: countSchema,
      over: countSchema,
      short: countSchema,
    }),
    totals: z.object({
      liveAds: countSchema,
      bySource: z.object({
        platsbanken: countSchema,
        greenhouse: countSchema,
        ashby: countSchema,
      }),
    }),
    histogram: z.array(countSchema).length(HISTOGRAM_BUCKETS),
    /**
     * One entry per live ad, for the field snapshot: half-weight held and in total.
     * An unscored ad is stored as `have = 0, total = 0`.
     */
    scores: z.object({ have: z.array(countSchema), total: z.array(countSchema) }),
    nextBest: nextBestSkillSchema.nullable(),
  })
  .refine((r) => r.scores.have.length === r.totals.liveAds, "one score per live ad")
  .refine((r) => r.scores.total.length === r.totals.liveAds, "one score per live ad");
export type ReportPayload = z.infer<typeof reportPayloadSchema>;
