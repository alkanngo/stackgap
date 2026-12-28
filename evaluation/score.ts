/**
 * tsx evaluation/score.ts [--disagreements]
 *
 * Reads evaluation/labels/{a,b}.json, adjudication.json and the predictions that sample.ts stored,
 * and writes evaluation/results.json: ids, links, labels and predictions, never ad text.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { QUALITY_FILE } from "../src/lib/metrics/registry";
import { TAXONOMY } from "../src/lib/skills/taxonomy";
import {
  adjudicationSchema,
  disagreements,
  labelFileSchema,
  labelsFor,
  reference,
  toLabels,
  type Labels,
} from "./labels";
import { agreement, presence, qualitySummary, requirementScores } from "./metrics";
import { PROVENANCE } from "./provenance";
import { manifestSchema, predictionsPath, predictionsSchema, SAMPLE_MANIFEST } from "./sample-file";

const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const manifest = manifestSchema.parse(json(SAMPLE_MANIFEST));
const ids = manifest.ads.map((a) => a.id);
const [a, b] = ["a", "b"].map((name) =>
  labelsFor(labelFileSchema.parse(json(`evaluation/labels/${name}.json`)), ids),
) as [Map<string, Labels>, Map<string, Labels>];

if (process.argv.includes("--disagreements")) {
  console.log(JSON.stringify(disagreements(a, b), null, 2));
  process.exit(0);
}

const adjudication = adjudicationSchema.parse(json("evaluation/labels/adjudication.json"));
const gold = reference(a, b, adjudication);
const output = predictionsSchema.parse(json(predictionsPath()));
if (output.sampledAt !== manifest.sampledAt) {
  throw new Error("the predictions belong to another sample; run eval:sample again");
}
const predicted = new Map<string, Labels>(
  ids.map((id) => {
    const found = output.ads[id];
    if (!found) throw new Error(`${id}: no prediction`);
    return [id, toLabels(found)];
  }),
);

const scores = presence(gold, predicted);
const list = (labels: Labels) =>
  [...labels]
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([slug, requirement]) => ({ slug, requirement }));
const only = (map: Map<string, Labels>, stratum: string) =>
  new Map(
    [...map].filter(([id]) => manifest.ads.some((ad) => ad.id === id && ad.stratum === stratum)),
  );

const results = {
  version: 1,
  generatedAt: new Date().toISOString(),
  seed: manifest.seed,
  sampledAt: manifest.sampledAt,
  extractorVersion: output.extractorVersion,
  ...PROVENANCE,
  sampleSize: ids.length,
  precision: scores.micro.precision,
  recall: scores.micro.recall,
  f1: scores.micro.f1,
  presence: scores,
  requirement: requirementScores(gold, predicted),
  agreement: agreement(
    a,
    b,
    TAXONOMY.map((s) => s.slug),
  ),
  strata: [...new Set(manifest.ads.map((ad) => ad.stratum))].map((stratum) => ({
    stratum,
    ...presence(only(gold, stratum), only(predicted, stratum)).micro,
  })),
  ads: manifest.ads.map((ad) => ({
    ...ad,
    reference: list(gold.get(ad.id)!),
    predicted: list(predicted.get(ad.id)!),
  })),
};
writeFileSync("evaluation/results.json", `${JSON.stringify(results, null, 2)}\n`);
// The short form that the app reads (QUALITY_FILE in src/lib/metrics/registry.ts).
mkdirSync(dirname(QUALITY_FILE), { recursive: true });
writeFileSync(QUALITY_FILE, `${JSON.stringify(qualitySummary(results), null, 2)}\n`);
const pct = (v: number | null) => (v === null ? "n/a" : (100 * v).toFixed(1));
console.log(
  `precision ${pct(results.precision)} % recall ${pct(results.recall)} % F1 ${pct(results.f1)} %`,
);
console.log(`requirement accuracy ${pct(results.requirement.accuracy)} %`);
console.log(`labeller agreement F1 ${pct(results.agreement.presence.f1)} %`);
for (const caveat of PROVENANCE.caveats) console.log(`note: ${caveat}`);
