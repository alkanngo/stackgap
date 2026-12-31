/** `npm run hn`: read the Hacker News threads and write data/trends/hn.json. Aggregates only. */
import { aggregateThreads, HN_PATH, monthsWithoutThread, writeHn } from "../src/hn/aggregate";
import { downloadThreads } from "../src/hn/download";

const threads = await downloadThreads({ log: (line) => console.log(line) });
const file = aggregateThreads(threads);
writeHn(file, new Date().toISOString().slice(0, 10));
const missing = monthsWithoutThread(threads.map((t) => t.month));
console.log(`months without a thread: ${missing.join(", ") || "none"}`);
console.log(
  `threads=${threads.length} quarters=${file.quarters.length} ` +
    `posts=${file.quarters.reduce((n, q) => n + q.ads, 0)} extractor=v${file.extractorVersion} -> ${HN_PATH}`,
);
