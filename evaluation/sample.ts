/**
 * npm run eval:sample
 *
 * Picks 60 live ads from the database (seeded and stratified, none from the development round), fetches their text again with the
 * ingest adapters and writes what the labellers read. The extractor's output on the same input the
 * ingest gives it goes to a separate folder, so a labeller never sees it.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { NormalizedAd } from "../src/contract";
import { closeDb, getSql } from "../src/db/client";
import { BOARDS } from "../src/ingest/boards";
import { createFetchJson, mapLimit } from "../src/ingest/http";
import { jobsFor, textHash } from "../src/ingest/run";
import { findContacts } from "../src/ingest/scrub";
import { EXTRACTOR_VERSION, extract } from "../src/lib/extract";
import {
  DEVELOPMENT_MANIFEST,
  manifestSchema,
  predictionsPath,
  SAMPLE_MANIFEST,
  textsDir,
} from "./sample-file";
import { SEED, seededOrder, stratifiedSample } from "./sampling";
import { scrubForLabelling } from "./scrub-text";

const development = manifestSchema.parse(JSON.parse(readFileSync(DEVELOPMENT_MANIFEST, "utf8")));
const used = development.ads.map((ad) => ad.id);

const sql = getSql();
// Not only the same ids: the same job posted again (same company and title) is left out too.
const live = await sql<
  { id: string; source: string; board: string; language: string | null; url: string }[]
>`
  select id, source, board, language, url from ads a
  where closed_at is null and id <> all(${used})
    and not exists (select 1 from ads u where u.id = any(${used})
      and lower(u.company) = lower(a.company) and lower(u.title) = lower(a.title))
  order by id`;
const usedBoards = await sql<{ source: string; board: string }[]>`
  select distinct source, board from ads where id = any(${used})`;
await closeDb();

const wanted = new Set([...live, ...usedBoards].map((ad) => `${ad.source}/${ad.board}`));
const jobs = jobsFor(createFetchJson(), BOARDS).filter((j) => wanted.has(`${j.source}/${j.board}`));
console.log(`fetching ${jobs.length} source boards again`);
const fetched = new Map<string, NormalizedAd>(
  (await mapLimit(jobs, 6, (job) => job.fetch()))
    .flatMap((result) => result.ads)
    .map((ad) => [`${ad.source}:${ad.externalId}`, ad]),
);
// Also out: the same description as a development ad, or as another ad already in the sample. An
// ad withdrawn since the ingest is skipped: the next one in the seeded order takes its place.
const fingerprint = (id: string) => textHash(fetched.get(id)!.text) ?? id;
const seen = new Set(used.filter((id) => fetched.has(id)).map(fingerprint));
const candidates = seededOrder(live.filter((ad) => fetched.has(ad.id))).filter((ad) => {
  const key = fingerprint(ad.id);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
const sample = stratifiedSample(candidates);
const sampledAt = new Date().toISOString();

mkdirSync(textsDir(), { recursive: true });
mkdirSync(dirname(predictionsPath()), { recursive: true });
for (const file of readdirSync(textsDir())) {
  if (file.endsWith(".json")) rmSync(join(textsDir(), file));
}

const predictions: Record<string, { slug: string; requirement: string }[]> = {};
// Listed by id, so that the order says nothing about the stratum.
const index = [...sample]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map(({ id }, i) => {
    const ad = fetched.get(id)!;
    const file = `${String(i + 1).padStart(2, "0")}.json`;
    const shown = {
      id,
      source: ad.source,
      title: scrubForLabelling(ad.title),
      company: scrubForLabelling(ad.company),
      text: scrubForLabelling(ad.text),
    };
    const content = `${JSON.stringify(shown, null, 2)}\n`;
    if (findContacts(shown.text).length > 0) throw new Error(`${id}: contact details remain`);
    writeFileSync(join(textsDir(), file), content);
    predictions[id] = extract({ title: ad.title, text: ad.text, company: ad.company }).map(
      ({ slug, requirement }) => ({ slug, requirement }),
    );
    return { file, id, source: ad.source, title: shown.title };
  });

const write = (path: string, value: unknown) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
write(join(textsDir(), "index.json"), index);
write(predictionsPath(), { sampledAt, extractorVersion: EXTRACTOR_VERSION, ads: predictions });
write(SAMPLE_MANIFEST, {
  seed: SEED,
  sampledAt,
  ads: sample.map(({ id, url, stratum }) => ({ id, url, stratum })),
});
const sizes = sample.reduce<Record<string, number>>(
  (n, ad) => ({ ...n, [ad.stratum]: (n[ad.stratum] ?? 0) + 1 }),
  {},
);
const overlap = sample.filter((ad) => used.includes(ad.id)).length;
console.log(`${index.length} ads in ${textsDir()}`, sizes, `overlap with development: ${overlap}`);
