/**
 * tsx evaluation/hn/sample.ts
 *
 * Draws the 40 posts and writes what the labellers read (under evidence/, never committed) and,
 * apart from it, what the extractor found. Commits ids and links only.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EXTRACTOR_VERSION, extract } from "../../src/lib/extract";
import { employerOf } from "../../src/hn/aggregate";
import { downloadThreads } from "../../src/hn/download";
import { scrubForLabelling } from "../scrub-text";
import { MANIFEST, PREDICTIONS, TEXTS } from "./files";
import { drawSample, SEED, textHashOf } from "./sampling";

// Every thread, from the official API. HN_CACHE=<dir> saves asking twice.
const threads = await downloadThreads({ log: (line) => console.log(line) });
const posts = threads.flatMap(({ month, posts }) =>
  posts.map((post) => ({
    id: `hn:${post.id}`,
    company: employerOf(post.title) ?? `hn:${post.id}`,
    title: post.title,
    textHash: textHashOf(`${post.title}\n${post.text}`),
    year: month.slice(0, 4),
    month,
    text: post.text,
  })),
);
const sample = drawSample(posts);
const sampledAt = new Date().toISOString();

const write = (path: string, value: unknown) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
rmSync(TEXTS, { recursive: true, force: true });
mkdirSync(TEXTS, { recursive: true });
mkdirSync(PREDICTIONS.slice(0, PREDICTIONS.lastIndexOf("/")), { recursive: true });

const predictions: Record<string, { slug: string; requirement: string }[]> = {};
const index = sample.map((post, i) => {
  const file = `${String(i + 1).padStart(2, "0")}.json`;
  write(`${TEXTS}/${file}`, {
    id: post.id,
    title: scrubForLabelling(post.title),
    text: scrubForLabelling(post.text),
  });
  predictions[post.id] = extract({
    title: post.title,
    text: post.text,
    company: employerOf(post.title) ?? undefined,
  }).map(({ slug, requirement }) => ({ slug, requirement }));
  return { file, id: post.id };
});
write(`${TEXTS}/index.json`, index);
write(PREDICTIONS, { sampledAt, extractorVersion: EXTRACTOR_VERSION, ads: predictions });
write(MANIFEST, {
  seed: SEED,
  sampledAt,
  ads: sample.map(({ id, month }) => ({ id, month })),
});
console.log(`${sample.length} posts in ${TEXTS}`);
