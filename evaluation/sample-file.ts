/**
 * What sample.ts writes. Under EVAL_ROOT (default `evidence`, gitignored):
 * `eval3/` for the labellers, one JSON per ad and an index, and `eval3-predictions/` for the
 * scorer only. The committed manifest holds ids and links, never ad text.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { requirementSchema } from "../src/contract";

export const SAMPLE_MANIFEST = "evaluation/sample.json";
/** One folder per round used to tune the extractor: none of their ads may be sampled again. */
export const DEVELOPMENT_DIR = "evaluation/development";

const root = () => process.env.EVAL_ROOT ?? "evidence";
export const textsDir = () => join(root(), "eval3");
export const predictionsPath = () => join(root(), "eval3-predictions", "predictions.json");

export const manifestSchema = z.object({
  seed: z.string(),
  sampledAt: z.string(),
  ads: z.array(z.object({ id: z.string(), url: z.string(), stratum: z.string() })),
});

export const adTextSchema = z.object({
  id: z.string(),
  source: z.string(),
  title: z.string(),
  company: z.string(),
  text: z.string(),
});

export const predictionsSchema = z.object({
  sampledAt: z.string(),
  extractorVersion: z.number().int(),
  ads: z.record(
    z.string(),
    z.array(z.object({ slug: z.string(), requirement: requirementSchema })),
  ),
});

/** Every ad of every development round. */
export function developmentAds(dir = DEVELOPMENT_DIR) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const file = join(dir, entry.name, "sample.json");
      return manifestSchema.parse(JSON.parse(readFileSync(file, "utf8"))).ads;
    });
}
