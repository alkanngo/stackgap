import { z } from "zod";
import {
  adLocationSchema,
  countSchema,
  instantSchema,
  requirementSchema,
  skillSlugSchema,
  sourceSchema,
  workplaceSchema,
} from "./core";

/** `board` value of every Platsbanken ad and run. */
export const PLATSBANKEN_BOARD = "platsbanken";

export function adId(source: z.infer<typeof sourceSchema>, externalId: string): string {
  return `${source}:${externalId}`;
}

/** What a source adapter returns for one ad. */
export const normalizedAdSchema = z.object({
  source: sourceSchema,
  externalId: z.string().min(1),
  board: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  city: z.string().min(1).nullable(),
  region: z.string().min(1).nullable(),
  /** ISO 3166-1 alpha-2, upper case. */
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  /** Every place of the ad, the main one first; `city`, `region`, `country` repeat the first. */
  locations: z.array(adLocationSchema),
  workplace: workplaceSchema,
  /** ISO 639-1, lower case. */
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .nullable(),
  url: z.url({ protocol: /^https?$/ }),
  publishedAt: instantSchema.nullable(),
  /** Plain text of the ad. Transient: processed in memory, never stored or logged. */
  text: z.string(),
});
export type NormalizedAd = z.infer<typeof normalizedAdSchema>;

/** One source/board fetch. Missing ads may be closed only when `complete` is true. */
export const sourceFetchResultSchema = z.object({
  source: sourceSchema,
  board: z.string().min(1),
  ads: z.array(normalizedAdSchema),
  /** Total reported by the upstream API, if it reports one. */
  apiTotal: countSchema.nullable(),
  /** Ads received upstream, before any role or location filtering. */
  fetched: countSchema,
  complete: z.boolean(),
  /**
   * How a source with a change feed was read. "stream": only the changes, so an ad that is not
   * among them stays open. "full": the whole set. Boards have neither.
   */
  mode: z.enum(["full", "stream"]).optional(),
  /** Ads that could not be read. Those with an id are neither stored nor closed. */
  invalid: z.number().int().nonnegative().optional(),
  invalidIds: z.array(z.string()).optional(),
  /** External ids the source says are gone. */
  removed: z.array(z.string()).optional(),
  /** What the run log should say about how the set was read. */
  note: z.string().optional(),
});
export type SourceFetchResult = z.infer<typeof sourceFetchResultSchema>;

export const SNIPPET_MAX_LENGTH = 200;

export const extractedSkillSchema = z.object({
  slug: skillSlugSchema,
  requirement: requirementSchema,
  /** Evidence from the ad text. Must pass the scrubber before it is stored. */
  snippet: z.string().min(1).max(SNIPPET_MAX_LENGTH),
});
export type ExtractedSkill = z.infer<typeof extractedSkillSchema>;

export interface ExtractorInput {
  title: string;
  text: string;
  /** Employer name: its own products count only inside a requirement section. */
  company?: string | null;
}
/** Pure and deterministic; at most one entry per slug, and only taxonomy slugs. */
export type Extractor = (input: ExtractorInput) => ExtractedSkill[];
/** `src/lib/extract` must export exactly this. Bump the version when results can change. */
export interface ExtractorModule {
  extract: Extractor;
  EXTRACTOR_VERSION: number;
}

export const INGEST_STATUSES = ["ok", "partial", "failed"] as const;
export const ingestStatusSchema = z.enum(INGEST_STATUSES);
export type IngestStatus = z.infer<typeof ingestStatusSchema>;

export const ingestRunResultSchema = z.object({
  source: sourceSchema,
  board: z.string().min(1),
  startedAt: instantSchema,
  finishedAt: instantSchema,
  status: ingestStatusSchema,
  apiTotal: countSchema.nullable(),
  fetched: countSchema,
  inserted: countSchema,
  updated: countSchema,
  closed: countSchema,
  /** Short technical message; must not contain ad text. */
  error: z.string().nullable(),
});
export type IngestRunResult = z.infer<typeof ingestRunResultSchema>;
