/**
 * tsx evaluation/hn/score.ts [--disagreements]
 *
 * Scores the extractor on the 40 Hacker News posts against the adjudicated labels, with the same
 * measures as the Swedish sample (../metrics.ts), and writes ids, labels and results only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { TAXONOMY } from "../../src/lib/skills/taxonomy";
import {
  adjudicationSchema,
  disagreements,
  labelFileSchema,
  labelsFor,
  reference,
} from "../labels";
import { toLabels, type Labels } from "../labels";
import { agreement, presence, requirementScores } from "../metrics";
import { HN_QUALITY, LABELS, MANIFEST, PREDICTIONS, RESULTS } from "./files";
import { summaryOf } from "./summary";

const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const notAdsSchema = z.object({ notAds: z.array(z.string()) });
const manifest = z
  .object({
    seed: z.string(),
    sampledAt: z.string(),
    ads: z.array(z.object({ id: z.string(), month: z.string() })),
  })
  .parse(json(MANIFEST));
const ids = manifest.ads.map((a) => a.id);

const labellers = ["a", "b"].map((name) => {
  const raw = json(`${LABELS}/${name}.json`);
  return {
    labels: labelsFor(labelFileSchema.parse(raw), ids),
    notAds: new Set(notAdsSchema.parse(raw).notAds),
  };
});
const [a, b] = labellers as [(typeof labellers)[number], (typeof labellers)[number]];
const contested = ids.filter((id) => a.notAds.has(id) !== b.notAds.has(id));

if (process.argv.includes("--disagreements")) {
  console.log(
    JSON.stringify({ skills: disagreements(a.labels, b.labels), notAds: contested }, null, 2),
  );
  process.exit(0);
}

const rawAdjudication = json(`${LABELS}/adjudication.json`);
const gold = reference(a.labels, b.labels, adjudicationSchema.parse(rawAdjudication));
// For a post the two disagreed on, the adjudicator's list says whether it is not an ad.
const decided = new Set(notAdsSchema.parse(rawAdjudication).notAds);
const notAds = ids.filter((id) => (contested.includes(id) ? decided.has(id) : a.notAds.has(id)));

const output = z
  .object({
    sampledAt: z.string(),
    extractorVersion: z.number().int(),
    ads: z.record(
      z.string(),
      z.array(
        z.object({ slug: z.string(), requirement: z.enum(["required", "preferred", "unknown"]) }),
      ),
    ),
  })
  .parse(json(PREDICTIONS));
if (output.sampledAt !== manifest.sampledAt)
  throw new Error("predictions belong to another sample");
const predicted = new Map<string, Labels>(
  ids.map((id) => {
    const found = output.ads[id];
    if (!found) throw new Error(`${id}: no prediction`);
    return [id, toLabels(found)];
  }),
);

const list = (labels: Labels) =>
  [...labels]
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([slug, requirement]) => ({ slug, requirement }));

const results = {
  version: 1,
  generatedAt: new Date().toISOString(),
  seed: manifest.seed,
  sampledAt: manifest.sampledAt,
  extractorVersion: output.extractorVersion,
  sampleSize: ids.length,
  notAds,
  presence: presence(gold, predicted),
  requirement: requirementScores(gold, predicted),
  agreement: agreement(
    a.labels,
    b.labels,
    TAXONOMY.map((s) => s.slug),
  ),
  ads: manifest.ads.map((ad) => ({
    ...ad,
    reference: list(gold.get(ad.id)!),
    predicted: list(predicted.get(ad.id)!),
  })),
};
const write = (path: string, value: unknown) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
write(RESULTS, results);
const summary = summaryOf(results);
write(HN_QUALITY, summary);
console.log(summary);
