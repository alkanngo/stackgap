/**
 * What sample.ts writes. Under EVAL_ROOT (default `evidence`, gitignored):
 * `eval2/` for the labellers, one JSON per ad and an index, and `eval2-predictions/` for the
 * scorer only. The committed manifest holds ids and links, never ad text.
 */
import { join } from "node:path";
import { z } from "zod";
import { requirementSchema } from "../src/contract";

export const SAMPLE_MANIFEST = "evaluation/sample.json";
/** The round used to tune the extractor: its ads may not be sampled again. */
export const DEVELOPMENT_MANIFEST = "evaluation/development/sample.json";

const root = () => process.env.EVAL_ROOT ?? "evidence";
export const textsDir = () => join(root(), "eval2");
export const predictionsPath = () => join(root(), "eval2-predictions", "predictions.json");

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
