/**
 * `npm run hn`: read the Hacker News threads and write data/trends/hn.json. Aggregates only.
 * Quarters that are over are taken from the file; `npm run hn -- --all` reads every thread anew.
 */
import { HN_PATH } from "../src/hn/aggregate";
import { refreshHn } from "../src/hn/refresh";

const started = Date.now();
const file = await refreshHn({
  all: process.argv.includes("--all"),
  log: (line) => console.log(line),
});
console.log(
  `quarters=${file.quarters.length} threads=${file.quarters.reduce((n, q) => n + q.threads, 0)} ` +
    `posts=${file.quarters.reduce((n, q) => n + q.ads, 0)} extractor=v${file.extractorVersion} ` +
    `seconds=${Math.round((Date.now() - started) / 1000)} -> ${HN_PATH}`,
);
