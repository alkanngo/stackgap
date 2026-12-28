/** What sample.ts writes. `text` exists only in the gitignored copy under evidence/eval/. */
import { z } from "zod";

export const SAMPLE_MANIFEST = "evaluation/sample.json";
export const SAMPLE_TEXTS = "evidence/eval/texts.json";

const entry = z.object({
  id: z.string(),
  url: z.string(),
  stratum: z.string(),
});

export const manifestSchema = z.object({
  seed: z.string(),
  sampledAt: z.string(),
  ads: z.array(entry),
});

export const textsSchema = z.array(
  entry.extend({
    title: z.string(),
    company: z.string(),
    language: z.string().nullable(),
    text: z.string(),
  }),
);
export type SampleText = z.infer<typeof textsSchema>[number];
