/**
 * npm run ingest [-- --source=platsbanken|greenhouse|ashby] [--board=name]
 * Exits 1 when any source board failed.
 */
import { parseArgs } from "node:util";
import { closeDb, getDb } from "../src/db/client";
import { BOARDS } from "../src/ingest/boards";
import { createFetchJson } from "../src/ingest/http";
import { jobsFor, runIngest } from "../src/ingest/run";

const { values } = parseArgs({
  options: { source: { type: "string" }, board: { type: "string" } },
});

const jobs = jobsFor(createFetchJson(), BOARDS).filter(
  (job) =>
    (!values.source || job.source === values.source) &&
    (!values.board || job.board === values.board),
);
if (jobs.length === 0) {
  console.error("ingest: no source board matches");
  process.exit(1);
}

const runs = await runIngest(getDb(), jobs, {
  log: (r) =>
    console.log(
      `${r.status.padEnd(7)} ${r.source.padEnd(11)} ${r.board.padEnd(14)} ` +
        `api=${r.apiTotal ?? "-"} fetched=${r.fetched} +${r.inserted} ~${r.updated} closed=${r.closed}` +
        (r.error ? ` (${r.error})` : ""),
    ),
});
await closeDb();

const sum = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((n, r) => n + pick(r), 0);
const failed = runs.filter((r) => r.status === "failed").length;
console.log(
  `total: boards=${runs.length} failed=${failed} partial=${runs.filter((r) => r.status === "partial").length} ` +
    `inserted=${sum((r) => r.inserted)} updated=${sum((r) => r.updated)} closed=${sum((r) => r.closed)}`,
);
process.exit(failed ? 1 : 0);
