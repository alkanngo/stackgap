import { z } from "zod";
import { countSchema, instantSchema, regionSchema, skillSchema } from "./core";
import { nextBestSkillSchema } from "./match";

/** Version 1 holds one set of numbers; version 2 holds one block per region. */
export const REPORT_VERSION = 1;
export const REPORT_VERSION_2 = 2;
/** Bucket `i` holds scored ads with ratio in [i*10 %, (i+1)*10 %); the last also holds 100 %. */
export const HISTOGRAM_BUCKETS = 10;

const blockShape = {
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
      /** Reports made before Lever was a source do not have it. */
      lever: countSchema.default(0),
    }),
  }),
  histogram: z.array(countSchema).length(HISTOGRAM_BUCKETS),
  /**
   * One entry per live ad, for the field snapshot: half-weight held and in total.
   * An unscored ad is stored as `have = 0, total = 0`.
   */
  scores: z.object({ have: z.array(countSchema), total: z.array(countSchema) }),
  nextBest: nextBestSkillSchema.nullable(),
};

type Scored = { totals: { liveAds: number }; scores: { have: number[]; total: number[] } };
const oneScorePerAd = (r: Scored) =>
  r.scores.have.length === r.totals.liveAds && r.scores.total.length === r.totals.liveAds;

/** The numbers of one region: what version 1 held, without `version`. */
export const reportBlockSchema = z
  .object(blockShape)
  .refine(oneScorePerAd, "one score per live ad");
export type ReportBlock = z.infer<typeof reportBlockSchema>;

/** Everything `/r/[id]` shows of a version 1 report. Stored once and never recomputed. */
export const reportPayloadSchema = z
  .object({ version: z.literal(REPORT_VERSION), ...blockShape })
  .refine(oneScorePerAd, "one score per live ad");
export type ReportPayload = z.infer<typeof reportPayloadSchema>;

/** Version 2: all regions frozen when the report is made. */
export const reportPayloadV2Schema = z.object({
  version: z.literal(REPORT_VERSION_2),
  /** The region the report was made for. */
  region: regionSchema,
  regions: z.record(regionSchema, reportBlockSchema),
});
export type ReportPayloadV2 = z.infer<typeof reportPayloadV2Schema>;

/** What `reports.payload` can hold. */
export const storedReportSchema = z.union([reportPayloadSchema, reportPayloadV2Schema]);
export type StoredReport = z.infer<typeof storedReportSchema>;
