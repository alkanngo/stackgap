/** The extraction evaluation, read from the two files the scoring script commits. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { QUALITY_FILE } from "@/lib/metrics/registry";

export const RESULTS_FILE = "evaluation/results.json";

const interval = z.object({ low: z.number(), high: z.number() }).nullable();
const share = z.number().min(0).max(1).nullable();

export const summarySchema = z.object({
  precision: share,
  recall: share,
  n: z.number().int().nonnegative(),
  precisionInterval: interval,
  recallInterval: interval,
  extractorVersion: z.number().int(),
  date: z.string(),
});

export const resultsSchema = z.object({
  f1: share,
  requirement: z.object({ accuracy: share, n: z.number().int(), accuracyInterval: interval }),
  agreement: z.object({ presence: z.object({ f1: share, kappa: z.number().nullable() }) }),
  strata: z.array(z.object({ stratum: z.string(), precision: share, recall: share })),
});

export type Quality = {
  summary: z.infer<typeof summarySchema> | null;
  results: z.infer<typeof resultsSchema> | null;
};

/** Null when the file is not there yet. A file that is there and malformed is an error. */
export async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return schema.parse(JSON.parse(text));
}

export async function readQuality(root: string = process.cwd()): Promise<Quality> {
  const [summary, results] = await Promise.all([
    readJson(join(/* turbopackIgnore: true */ root, QUALITY_FILE), summarySchema),
    readJson(join(/* turbopackIgnore: true */ root, RESULTS_FILE), resultsSchema),
  ]);
  return { summary, results };
}
